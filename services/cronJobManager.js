const cron = require('node-cron');
const { getActiveCronConfigs, getAllCronConfigs, logJobExecution } = require('../database');
const smsService = require('./smsService');
const cellMonitorService = require('./cellMonitorService');

class CronJobManager {
  constructor() {
    this.jobs = new Map();
    this.jobConfigs = new Map(); // Lưu cấu hình hiện tại của các jobs
    this.configCheckInterval = null;
  }

  // Khởi tạo tất cả cron jobs từ database
  async initializeCronJobs() {
    try {
      console.log('⏰ Đang khởi tạo cron jobs từ database...');
      
      const configs = await getActiveCronConfigs();
      
      for (const config of configs) {
        this.createCronJob(config);
        // Lưu cấu hình hiện tại
        this.jobConfigs.set(config.id, {
          name: config.name,
          schedule: config.schedule,
          isActive: config.isActive
        });
      }
      
      console.log(`✅ Đã khởi tạo ${configs.length} cron jobs hoạt động.`);
      
      // Thiết lập kiểm tra thay đổi cấu hình mỗi 5 phút
      this.startConfigMonitoring();
      
    } catch (error) {
      console.error('❌ Lỗi khởi tạo cron jobs:', error.message);
      throw error;
    }
  }

  // Giám sát thay đổi cấu hình trong database
  startConfigMonitoring() {
    this.configCheckInterval = setInterval(async () => {
      try {
        console.log('🔍 Kiểm tra cập nhật cấu hình...');
        await this.reloadJobsFromDatabase();
      } catch (error) {
        console.error('❌ Lỗi kiểm tra cấu hình:', error.message);
      }
    }, 5 * 60 * 1000); // 5 phút
    
    console.log('👀 Đã bật giám sát thay đổi cấu hình (mỗi 5 phút)');
  }

  // Reload jobs từ database
  async reloadJobsFromDatabase() {
    const configs = await getAllCronConfigs(); // Lấy tất cả configs để kiểm tra thay đổi
    const currentJobIds = new Set(this.jobs.keys());
    const newJobIds = new Set(configs.filter(c => c.isActive).map(c => c.id)); // Chỉ jobs hoạt động mới cần chạy
    
    // Kiểm tra jobs cần xóa (không còn trong database hoặc bị vô hiệu hóa)
    for (const jobId of currentJobIds) {
      if (!newJobIds.has(jobId)) {
        this.stopJob(jobId);
        console.log(`🗑️ Đã xóa job ID: ${jobId}`);
      }
    }
    
    // Kiểm tra jobs cần thêm hoặc cập nhật
    for (const config of configs) {
      // Chỉ xử lý jobs hoạt động
      if (!config.isActive) {
        // Nếu job này đang chạy nhưng bị tắt, dừng nó
        if (currentJobIds.has(config.id)) {
          this.stopJob(config.id);
          console.log(`⏸️ Đã tạm dừng job: ${config.name}`);
        }
        continue;
      }
      
      const existingConfig = this.jobConfigs.get(config.id);
      
      if (!currentJobIds.has(config.id)) {
        // Job mới hoặc job vừa được kích hoạt lại
        this.createCronJob(config);
        this.jobConfigs.set(config.id, {
          name: config.name,
          schedule: config.schedule,
          isActive: config.isActive
        });
        console.log(`➕ Đã thêm job mới: ${config.name} (${config.schedule})`);
        
      } else if (existingConfig) {
        // Kiểm tra job đã có xem có thay đổi cấu hình không
        const hasChanged = 
          existingConfig.name !== config.name ||
          existingConfig.schedule !== config.schedule ||
          existingConfig.isActive !== config.isActive;
          
        if (hasChanged) {
          // Cấu hình đã thay đổi, cần tạo lại job
          console.log(`🔄 Phát hiện thay đổi cấu hình job ID ${config.id}:`);
          if (existingConfig.name !== config.name) {
            console.log(`   - Tên: "${existingConfig.name}" → "${config.name}"`);
          }
          if (existingConfig.schedule !== config.schedule) {
            console.log(`   - Lịch trình: "${existingConfig.schedule}" → "${config.schedule}"`);
          }
          if (existingConfig.isActive !== config.isActive) {
            console.log(`   - Trạng thái: ${existingConfig.isActive ? 'Hoạt động' : 'Tạm dừng'} → ${config.isActive ? 'Hoạt động' : 'Tạm dừng'}`);
          }
          
          // Dừng job cũ và tạo job mới
          this.stopJob(config.id);
          this.createCronJob(config);
          this.jobConfigs.set(config.id, {
            name: config.name,
            schedule: config.schedule,
            isActive: config.isActive
          });
          console.log(`✅ Đã cập nhật job: ${config.name}`);
        }
      }
    }
  }

  // Tạo một cron job
  createCronJob(config) {
    try {
      // Hủy job cũ nếu có
      if (this.jobs.has(config.id)) {
        this.jobs.get(config.id).stop();
        this.jobs.delete(config.id);
      }

      // Tạo job mới
      const job = cron.schedule(config.schedule, async () => {
        const startTime = Date.now();
        console.log(`🚀 Bắt đầu thực hiện job: ${config.name} (${new Date().toLocaleString()})`);
        
        try {
          // Thực hiện công việc (giám sát cell và gửi SMS)
          console.log('🔍 Bắt đầu quy trình giám sát cell...');
          const result = await cellMonitorService.runMonitoringWorkflow();

          const executionTime = Date.now() - startTime;
          
          // Ghi log thành công
          const logMessage = `Job hoàn thành - Xử lý: ${result.dataProcessed.savedCount} bản ghi, Cảnh báo: ${result.alertsSent.alertCount}`;
          await logJobExecution(config.name, 'SUCCESS', logMessage);
          console.log(`✅ Job ${config.name} hoàn thành thành công (${executionTime}ms).`);
          console.log(`📊 Kết quả: ${logMessage}`);

        } catch (error) {
          const executionTime = Date.now() - startTime;
          
          // Ghi log lỗi
          await logJobExecution(config.name, 'ERROR', error.message);
          console.error(`❌ Lỗi thực hiện job ${config.name}:`, error.message);
        }
      }, {
        scheduled: false,
        timezone: "Asia/Ho_Chi_Minh"
      });

      // Lưu job vào map
      this.jobs.set(config.id, job);

      // Bắt đầu job nếu đang active
      if (config.isActive) {
        job.start();
        console.log(`⏰ Job "${config.name}" đã được lên lịch: ${config.schedule}`);
      }

    } catch (error) {
      console.error(`❌ Lỗi tạo cron job ${config.name}:`, error.message);
    }
  }

  // Restart tất cả cron jobs
  async restartCronJobs() {
    try {
      console.log('🔄 Đang restart cron jobs...');
      
      // Dừng tất cả jobs hiện tại
      this.stopAllJobs();
      
      // Khởi tạo lại từ database
      await this.initializeCronJobs();
      
      console.log('✅ Đã restart thành công tất cả cron jobs.');
    } catch (error) {
      console.error('❌ Lỗi restart cron jobs:', error.message);
    }
  }

  // Dừng tất cả jobs
  stopAllJobs() {
    // Dừng interval giám sát
    if (this.configCheckInterval) {
      clearInterval(this.configCheckInterval);
      this.configCheckInterval = null;
    }
    
    // Dừng tất cả jobs
    this.jobs.forEach((job, id) => {
      job.stop();
      console.log(`🛑 Đã dừng job ID: ${id}`);
    });
    this.jobs.clear();
    this.jobConfigs.clear();
  }

  // Dừng một job cụ thể
  stopJob(jobId) {
    if (this.jobs.has(jobId)) {
      this.jobs.get(jobId).stop();
      this.jobs.delete(jobId);
      this.jobConfigs.delete(jobId);
      console.log(`🛑 Đã dừng job ID: ${jobId}`);
    }
  }

  // Lấy trạng thái của tất cả jobs
  getJobsStatus() {
    const status = [];
    this.jobs.forEach((job, id) => {
      const config = this.jobConfigs.get(id);
      status.push({
        id: id,
        name: config?.name || 'Unknown',
        schedule: config?.schedule || 'Unknown',
        isActive: config?.isActive || false,
        running: job.running || false
      });
    });
    return status;
  }
}

module.exports = new CronJobManager();
