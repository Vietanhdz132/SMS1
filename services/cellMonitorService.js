const {
    getActiveCellConfigs,
    saveCellData,
    checkThresholdViolations,
    markAsNotified
} = require('../database');
const smsService = require('./smsService');


class CellMonitorService {
    constructor() {
        this.monitoredCells = new Map(); // Cache các cell đang được giám sát
    }

    /**
     * Tải lại danh sách cell cần giám sát từ database
     */
    async reloadMonitoredCells() {
        try {
            const configs = await getActiveCellConfigs();
            this.monitoredCells.clear();

            configs.forEach(config => {
                this.monitoredCells.set(config.cell_name, {
                    id: config.id,
                    dbm_threshold: config.dbm_threshold,
                    description: config.description
                });
            });

            console.log(`📋 Đã tải ${configs.length} cell cần giám sát`);
            return configs.length;
        } catch (error) {
            console.error('❌ Lỗi tải danh sách cell giám sát:', error.message);
            throw error;
        }
    }

    /**
     * Xử lý dữ liệu cell từ nguồn bên ngoài
     * @param {Array} rawData - Mảng dữ liệu thô từ nguồn bên ngoài
     */
    async processCellData(rawData) {
        try {
            console.log(`📊 Bắt đầu xử lý ${rawData.length} bản ghi dữ liệu cell...`);

            // Đảm bảo có cache của các cell cần giám sát
            if (this.monitoredCells.size === 0) {
                await this.reloadMonitoredCells();
            }

            let processedCount = 0;
            let savedCount = 0;

            for (const record of rawData) {
                try {
                    // Validate dữ liệu đầu vào
                    if (!this.validateRecord(record)) {
                        continue;
                    }

                    const { cellName, time, dbmValue, otherData } = this.parseRecord(record);

                    // Chỉ xử lý cell nằm trong danh sách giám sát
                    if (this.monitoredCells.has(cellName)) {
                        await saveCellData(cellName, time, dbmValue, otherData);
                        savedCount++;
                    }

                    processedCount++;
                } catch (recordError) {
                    console.error(`⚠️ Lỗi xử lý bản ghi:`, recordError.message);
                }
            }

            console.log(`✅ Đã xử lý ${processedCount}/${rawData.length} bản ghi, lưu ${savedCount} bản ghi có giá trị`);
            return { processedCount, savedCount };
        } catch (error) {
            console.error('❌ Lỗi xử lý dữ liệu cell:', error.message);
            throw error;
        }
    }

    /**
     * Validate dữ liệu đầu vào
     */
    validateRecord(record) {
        // Kiểm tra các trường bắt buộc
        if (!record.cellName || !record.time || record.dbmValue === undefined) {
            return false;
        }

        // Kiểm tra định dạng thời gian
        const timeObj = new Date(record.time);
        if (isNaN(timeObj.getTime())) {
            return false;
        }

        // Kiểm tra giá trị dBm hợp lệ (thường từ -115 đến 0)
        const dbm = parseFloat(record.dbmValue);
        if (isNaN(dbm) || dbm < -115 || dbm > 0) {
            return false;
        }

        return true;
    }

    /**
     * Parse và chuẩn hóa dữ liệu
     */
    parseRecord(record) {
        return {
            cellName: record.cellName.trim(),
            time: new Date(record.time),
            dbmValue: parseFloat(record.dbmValue),
            otherData: {
                eNodeBName: record.eNodeBName || null,
                functionName: record.functionName || null,
                localCellId: record.localCellId || null,
                integrity: record.integrity || null,
                // Thêm các trường khác nếu cần
                ...record.additionalData
            }
        };
    }

    /**
     * Kiểm tra và gửi SMS cho các cell vượt ngưỡng
     */
    async checkAndSendAlerts() {
        try {
            console.log('🔍 Kiểm tra các cell vượt ngưỡng...');

            const violations = await checkThresholdViolations();

            if (violations.length === 0) {
                console.log('✅ Không có cell nào vượt ngưỡng');
                return { alertCount: 0, sentCount: 0 };
            }

            console.log(`⚠️ Phát hiện ${violations.length} cell vượt ngưỡng`);

            // Tạo message SMS
            const message = this.formatSMSMessage(violations);

            // Gửi SMS (sẽ sử dụng smsService hiện có)
            const sentCount = await smsService.sendSMSWithCustomMessage(message);

            // Đánh dấu đã gửi thông báo
            const cellDataIds = violations.map(v => v.id);
            await markAsNotified(cellDataIds);

            console.log(`📱 Đã gửi SMS cảnh báo cho ${sentCount} số điện thoại`);

            return {
                alertCount: violations.length,
                sentCount,
                message
            };
        } catch (error) {
            console.error('❌ Lỗi kiểm tra và gửi cảnh báo:', error.message);
            throw error;
        }
    }

    /**
     * Format message SMS từ danh sách vi phạm
     */
    formatSMSMessage(violations) {
        let message = 'CANH BAO CELL VUOT NGUONG dBm:\\n\\n';

        violations.forEach(violation => {
            const time = new Date(violation.time).toLocaleString('vi-VN');
            message += `${violation.cell_name} ${time}\\n`;
        });

        // Cắt message nếu quá dài (SMS có giới hạn ký tự)
        if (message.length > 450) {
            message = message.substring(0, 447) + '...';
        }

        return message;
    }

    /**
     * Mô phỏng việc lấy dữ liệu từ nguồn bên ngoài
     * (Thay thế bằng logic thực tế để kết nối với nguồn dữ liệu)
     */
    async fetchDataFromExternalSource() {
        try {
            console.log('📡 Đang lấy dữ liệu từ nguồn bên ngoài...');

            // TODO: Thay thế bằng logic thực tế
            // Ví dụ: kết nối API, đọc file, kết nối database khác, etc.

            // Dữ liệu mẫu để test
            const mockData = [
                {
                    cellName: 'HT_THA_BAC_CAY_M4BA',
                    time: new Date(),
                    dbmValue: -110, // Vượt ngưỡng -115
                    eNodeBName: 'HT_THA_BAC',
                    functionName: 'CELL_FDD',
                    localCellId: 11,
                    integrity: '100%'
                },
                {
                    cellName: 'HT_HTH_THACH_LINH_3_M4BA',
                    time: new Date(),
                    dbmValue: -120, // Không vượt ngưỡng
                    eNodeBName: 'HT_HTH_THACH',
                    functionName: 'CELL_FDD',
                    localCellId: 11,
                    integrity: '100%'
                }
            ];

            console.log(`📊 Đã lấy ${mockData.length} bản ghi từ nguồn bên ngoài`);
            return mockData;
        } catch (error) {
            console.error('❌ Lỗi lấy dữ liệu từ nguồn bên ngoài:', error.message);
            throw error;
        }
    }

    /**
     * Thực hiện full workflow: lấy dữ liệu -> xử lý -> kiểm tra -> gửi SMS
     */
    async runMonitoringWorkflow() {
        try {
            console.log('🚀 Bắt đầu quy trình giám sát cell...');

            // 1. Lấy dữ liệu từ nguồn bên ngoài
            const rawData = await this.fetchDataFromExternalSource();

            // 2. Xử lý và lưu dữ liệu
            const processResult = await this.processCellData(rawData);

            // 3. Kiểm tra ngưỡng và gửi cảnh báo
            const alertResult = await this.checkAndSendAlerts();

            console.log('✅ Hoàn thành quy trình giám sát cell');

            return {
                dataProcessed: processResult,
                alertsSent: alertResult
            };
        } catch (error) {
            console.error('❌ Lỗi trong quy trình giám sát cell:', error.message);
            throw error;
        }
    }
}

module.exports = new CellMonitorService();
