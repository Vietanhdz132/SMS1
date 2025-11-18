const express = require('express');
const cron = require('node-cron');
const mariadb = require('mariadb');
require('dotenv').config();

const { initializeDatabase } = require('./database');
const cronJobManager = require('./services/cronJobManager');
const smsService = require('./services/smsService');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Function để setup database cơ bản
async function setupDatabase() {
  let conn;
  try {
    console.log('🔧 Đang setup database cơ bản...');
    
    // Kết nối database
    conn = await mariadb.createConnection({
      host: process.env.DB_HOST,
      port: process.env.DB_PORT,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME
    });
    
    // Tạo các bảng cơ bản (không có data)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS cron_configs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL COMMENT 'Tên của cron job',
        schedule VARCHAR(50) NOT NULL COMMENT 'Cron expression (ví dụ: 0 6 * * *)',
        isActive TINYINT(1) DEFAULT 1 COMMENT '1 = hoạt động, 0 = tạm dừng',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_active (isActive),
        INDEX idx_created (created_at)
      ) ENGINE=InnoDB COMMENT='Bảng cấu hình các cron jobs'
    `);
    
    await conn.query(`
      CREATE TABLE IF NOT EXISTS job_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        job_name VARCHAR(255) NOT NULL COMMENT 'Tên job đã thực thi',
        status VARCHAR(50) NOT NULL COMMENT 'Trạng thái: SUCCESS, ERROR, RUNNING',
        message TEXT COMMENT 'Chi tiết thông báo',
        executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        execution_time_ms INT DEFAULT NULL COMMENT 'Thời gian thực thi (milliseconds)',
        INDEX idx_job_name (job_name),
        INDEX idx_status (status),
        INDEX idx_executed (executed_at)
      ) ENGINE=InnoDB COMMENT='Bảng lưu logs thực thi các jobs'
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS phone_numbers (
        id INT AUTO_INCREMENT PRIMARY KEY,
        phone_number VARCHAR(15) NOT NULL,
        name VARCHAR(255) DEFAULT NULL COMMENT 'Tên của chủ số điện thoại',
        group_name VARCHAR(100) DEFAULT 'default' COMMENT 'Nhóm số điện thoại',
        is_active TINYINT(1) DEFAULT 1 COMMENT '1 = hoạt động, 0 = tạm dừng',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY unique_phone (phone_number),
        INDEX idx_active (is_active),
        INDEX idx_group (group_name)
      ) ENGINE=InnoDB COMMENT='Bảng danh sách số điện thoại để gửi SMS'
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS cell_monitor_configs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        cell_name VARCHAR(255) NOT NULL COMMENT 'Tên cell cần giám sát',
        dbm_threshold DECIMAL(5,2) DEFAULT -115.00 COMMENT 'Ngưỡng dBm để cảnh báo',
        description TEXT DEFAULT NULL COMMENT 'Mô tả về cell',
        is_active TINYINT(1) DEFAULT 1 COMMENT '1 = giám sát, 0 = tạm dừng',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY unique_cell_name (cell_name),
        INDEX idx_active (is_active),
        INDEX idx_threshold (dbm_threshold)
      ) ENGINE=InnoDB COMMENT='Bảng cấu hình giám sát các cell'
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS interference_threshold_config (
        id INT AUTO_INCREMENT PRIMARY KEY,
        config_name VARCHAR(255) NOT NULL UNIQUE COMMENT 'Tên cấu hình',
        threshold_value DECIMAL(5,2) NOT NULL COMMENT 'Giá trị ngưỡng dBm để gửi SMS',
        description TEXT DEFAULT NULL COMMENT 'Mô tả về cấu hình ngưỡng',
        is_active TINYINT(1) DEFAULT 1 COMMENT '1 = hoạt động, 0 = tạm dừng',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_active (is_active),
        INDEX idx_threshold (threshold_value)
      ) ENGINE=InnoDB COMMENT='Bảng cấu hình ngưỡng interference để gửi SMS'
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS cell_data (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        cell_name VARCHAR(255) NOT NULL COMMENT 'Tên cell',
        time DATETIME NOT NULL COMMENT 'Thời gian đo',
        dbm_value DECIMAL(5,2) NOT NULL COMMENT 'Giá trị L.UL.Interference.Avg(dBm)',
        other_data JSON DEFAULT NULL COMMENT 'Các dữ liệu khác (eNodeB, Function, etc.)',
        is_notified TINYINT(1) DEFAULT 0 COMMENT 'Đã gửi thông báo hay chưa',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_cell_time (cell_name, time),
        INDEX idx_time (time),
        INDEX idx_dbm_value (dbm_value),
        INDEX idx_notified (is_notified),
        INDEX idx_cell_notified (cell_name, is_notified)
      ) ENGINE=InnoDB COMMENT='Bảng dữ liệu giám sát các cell'
    `);
    
    console.log('✅ Setup database cơ bản thành công');
    
  } catch (error) {
    console.error('❌ Lỗi setup database:', error);
    throw error;
  } finally {
    if (conn) conn.close();
  }
}

// Khởi tạo database và cron jobs
async function initializeApp() {
  try {
    console.log('🚀 Đang khởi tạo ứng dụng Cron Job SMS...');
    
    // 1. Setup database cơ bản (tạo bảng)
    await setupDatabase();
    
    // 2. Khởi tạo database với dữ liệu mặc định (chỉ khi chưa có)
    await initializeDatabase();
    console.log('✅ Database đã được khởi tạo hoàn chỉnh');
    
    // Test kết nối SMPP
    try {
      await smsService.testConnection();
      console.log('✅ SMPP connection test thành công');
    } catch (error) {
      console.warn('⚠️  SMPP connection test thất bại:', error.message);
      console.warn('⚠️  Ứng dụng sẽ tiếp tục hoạt động nhưng SMS có thể không gửi được');
    }
    
    await cronJobManager.initializeCronJobs();
    console.log('✅ Cron jobs đã được khởi tạo');
    
    console.log('🎉 Ứng dụng đã sẵn sàng hoạt động!');
  } catch (error) {
    console.error('❌ Lỗi khởi tạo ứng dụng:', error);
    process.exit(1);
  }
}

// Route cơ bản để kiểm tra trạng thái
app.get('/health', (req, res) => {
  const stats = smsService.getStats();
  res.json({ 
    status: 'OK', 
    message: 'Cron Job SMS đang hoạt động',
    database: process.env.DB_NAME,
    smpp: {
      host: process.env.SMPP_HOST,
      port: process.env.SMPP_PORT,
      systemId: process.env.SMPP_SYSTEM_ID
    },
    smsStats: stats,
    timestamp: new Date().toISOString()
  });
});

// Route để test gửi SMS thủ công
app.post('/test-sms', async (req, res) => {
  try {
    const { message, groupName, phoneNumber } = req.body || {};
    console.log('🧪 Test gửi SMS thủ công...');
    
    let result;
    if (phoneNumber) {
      // Gửi đến số cụ thể
      result = await smsService.sendSingleSMS(phoneNumber, message);
    } else {
      // Gửi đến tất cả số trong database hoặc group cụ thể
      result = await smsService.sendSMS(message, groupName);
    }
    
    res.json({ 
      success: true, 
      message: 'Test SMS đã được gửi thành công',
      result,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('❌ Lỗi test SMS:', error.message);
    res.status(500).json({ 
      success: false, 
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Route để xem logs SMS
app.get('/sms-logs', (req, res) => {
  const logs = smsService.getLogs();
  const stats = smsService.getStats();
  res.json({
    logs: logs.slice(0, 20), // 20 logs gần nhất
    stats,
    timestamp: new Date().toISOString()
  });
});

// Route để lấy danh sách số điện thoại
app.get('/phone-numbers', async (req, res) => {
  try {
    const { getActivePhoneNumbers, getAllPhoneNumbers } = require('./database');
    const { active, group } = req.query;
    
    let phones;
    if (active === 'true') {
      phones = await getActivePhoneNumbers(group);
    } else {
      phones = await getAllPhoneNumbers();
    }
    
    res.json({
      success: true,
      phones,
      count: phones.length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('❌ Lỗi lấy danh sách số điện thoại:', error.message);
    res.status(500).json({ 
      success: false, 
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Route để thêm số điện thoại
app.post('/phone-numbers', async (req, res) => {
  try {
    const { addPhoneNumber } = require('./database');
    const { phoneNumber, name, groupName, isActive } = req.body;
    
    if (!phoneNumber) {
      return res.status(400).json({
        success: false,
        error: 'Số điện thoại là bắt buộc',
        timestamp: new Date().toISOString()
      });
    }
    
    const result = await addPhoneNumber(phoneNumber, name, groupName || 'default', isActive !== false);
    
    res.json({
      success: true,
      message: 'Đã thêm số điện thoại thành công',
      result,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('❌ Lỗi thêm số điện thoại:', error.message);
    res.status(500).json({ 
      success: false, 
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Route để lấy cấu hình cell monitor
app.get('/cell-configs', async (req, res) => {
  try {
    const mariadb = require('mariadb');
    const conn = await mariadb.createConnection({
      host: process.env.DB_HOST,
      port: process.env.DB_PORT,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME
    });
    
    const { active } = req.query;
    let query = 'SELECT * FROM cell_monitor_configs';
    if (active === 'true') {
      query += ' WHERE is_active = 1';
    }
    query += ' ORDER BY cell_name';
    
    const configs = await conn.query(query);
    await conn.close();
    
    res.json({
      success: true,
      configs,
      count: configs.length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('❌ Lỗi lấy cấu hình cell:', error.message);
    res.status(500).json({ 
      success: false, 
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Route để lấy cấu hình ngưỡng interference
app.get('/threshold-configs', async (req, res) => {
  try {
    const mariadb = require('mariadb');
    const conn = await mariadb.createConnection({
      host: process.env.DB_HOST,
      port: process.env.DB_PORT,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME
    });
    
    const { active } = req.query;
    let query = 'SELECT * FROM interference_threshold_config';
    if (active === 'true') {
      query += ' WHERE is_active = 1';
    }
    query += ' ORDER BY config_name';
    
    const configs = await conn.query(query);
    await conn.close();
    
    res.json({
      success: true,
      configs,
      count: configs.length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('❌ Lỗi lấy cấu hình ngưỡng:', error.message);
    res.status(500).json({ 
      success: false, 
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Route để cập nhật ngưỡng SMS
app.put('/threshold-configs/:id', async (req, res) => {
  try {
    const mariadb = require('mariadb');
    const conn = await mariadb.createConnection({
      host: process.env.DB_HOST,
      port: process.env.DB_PORT,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME
    });
    
    const { id } = req.params;
    const { threshold_value, description, is_active } = req.body;
    
    const result = await conn.query(
      'UPDATE interference_threshold_config SET threshold_value = ?, description = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [threshold_value, description, is_active, id]
    );
    
    await conn.close();
    
    res.json({
      success: true,
      message: 'Đã cập nhật cấu hình ngưỡng thành công',
      affectedRows: result.affectedRows,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('❌ Lỗi cập nhật cấu hình ngưỡng:', error.message);
    res.status(500).json({ 
      success: false, 
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Khởi tạo ứng dụng
initializeApp();

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Đang tắt ứng dụng...');
  
  try {
    cronJobManager.stopAllJobs();
    console.log('✅ Đã dừng tất cả cron jobs');
    
    const { closePool } = require('./database');
    await closePool();
    console.log('✅ Đã đóng kết nối database');
    
    console.log('👋 Ứng dụng đã tắt hoàn toàn');
    process.exit(0);
  } catch (error) {
    console.error('❌ Lỗi khi tắt ứng dụng:', error);
    process.exit(1);
  }
});

app.listen(PORT, () => {
  console.log(`\n📡 Server đang chạy trên port ${PORT}`);
  console.log(`🔗 Health check: http://localhost:${PORT}/health`);
  console.log(`🧪 Test SMS: POST http://localhost:${PORT}/test-sms`);
  console.log(`📊 SMS Logs: http://localhost:${PORT}/sms-logs`);
  console.log(`� Phone Numbers: http://localhost:${PORT}/phone-numbers`);
  console.log(`🏢 Cell Configs: http://localhost:${PORT}/cell-configs`);
  console.log(`⚡ Threshold Configs: http://localhost:${PORT}/threshold-configs`);
  console.log(`📡 SMPP: ${process.env.SMPP_SYSTEM_ID}@${process.env.SMPP_HOST}:${process.env.SMPP_PORT}`);
  console.log(`⏰ Cron jobs sẽ chạy theo lịch trình trong database`);
  console.log(`📏 Ngưỡng SMS mặc định: -115 dBm\n`);
});
