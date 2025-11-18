const smpp = require('smpp');
const fs = require('fs');
const path = require('path');
const { getActivePhoneNumbers } = require('../database');
require('dotenv').config();

const smppConfig = {
  host: process.env.SMPP_HOST || '10.51.37.196',
  port: parseInt(process.env.SMPP_PORT) || 6200,
  systemId: process.env.SMPP_SYSTEM_ID || '9321',
  password: process.env.SMPP_PASSWORD || 'ttmlmb',
  addressRange: process.env.SMPP_ADDRESS_RANGE || '9321',
  systemType: '',
  ton: 1,
  npi: 1,
  sourceAddr: process.env.SMPP_SOURCE_ADDR || '9321',
  sourceTon: 1,
  sourceNpi: 1,
  destTon: 1,
  destNpi: 1,
  submitMode: 'ShortMessage',
  dataCoding: 8, // UCS2
};

class SMSSender {
  constructor() {
    this.client = null;
    this.logPath = path.join(__dirname, '../logs/sms_log.txt');

    // Tạo thư mục logs nếu chưa có
    const logsDir = path.dirname(this.logPath);
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }
  }

  log(message) {
    const timestamp = new Date().toISOString();
    const logEntry = `${timestamp}: ${message}\n`;
    console.log(message);

    try {
      fs.appendFileSync(this.logPath, logEntry);
    } catch (error) {
      console.error('Lỗi ghi log file:', error.message);
    }
  }

  async connect(timeoutMs = 15000) {
    return Promise.race([
      new Promise((resolve, reject) => {
        try {
          this.client = new smpp.Session({
            host: smppConfig.host,
            port: smppConfig.port,
            auto_enquire_link_period: 30000
          });

          this.client.once('connect', () => {
            this.log('Connected to SMSC');
            resolve(true);
          });

          this.client.once('error', (err) => {
            this.log(`SMSC connection error: ${err?.message}`);
            reject(err);
          });
        } catch (err) {
          this.log(`Connection attempt failed: ${err?.message}`);
          reject(err);
        }
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Kết nối đến SMSC bị timeout sau 15 giây')), timeoutMs)
      )
    ]);
  }

  async bind(timeoutMs = 10000) {
    if (!this.client) throw new Error('SMPP client is not connected');
    if (this.client.state === 'bound_trx') {
      this.log('Already bound to SMSC');
      return true;
    }

    return Promise.race([
      new Promise((resolve, reject) => {
        try {
          this.client.bind_transceiver({
            system_id: smppConfig.systemId,
            password: smppConfig.password,
            interface_version: 0x34,
            system_type: '',
            addr_ton: smppConfig.ton,
            addr_npi: smppConfig.npi,
            address_range: smppConfig.addressRange,
          }, (pdu) => {
            if (pdu.command_status === 0) {
              this.log('Successfully bound to SMSC');
              resolve(true);
            } else {
              console.error('Bind failed with status >>>', pdu);
              this.log(`Bind failed with status: ${pdu.command_status}`);
              reject(new Error(`Bind failed with status: ${pdu.command_status}`));
            }
          });
        } catch (err) {
          this.log(`Bind attempt failed: ${err?.message}`);
          reject(err);
        }
      }),
      new Promise((_, reject) =>
        setTimeout(() => {
          this.log(`Bind timeout after ${timeoutMs}ms`);
          reject(new Error(`Bind bị timeout sau ${timeoutMs / 1000} giây`));
        }, timeoutMs)
      )
    ]);
  }

  async sendSMSMessage(phoneNumber, message, timeoutMs = 10000) {
    if (!this.client) throw new Error('Not connected to SMSC');

    return Promise.race([
      new Promise((resolve, reject) => {
        const params = {
          source_addr_ton: smppConfig.sourceTon,
          source_addr_npi: smppConfig.sourceNpi,
          source_addr: smppConfig.sourceAddr,
          dest_addr_ton: smppConfig.destTon,
          dest_addr_npi: smppConfig.destNpi,
          destination_addr: phoneNumber,
          data_coding: smppConfig.dataCoding,
          short_message: Buffer.from(message, 'ucs2').swap16()
        };

        params.validity_period = new Date(Date.now() + 48 * 60 * 60 * 1000)
          .toISOString()
          .replace(/[-:]/g, '')
          .slice(0, 12) + '000+';

        try {
          this.client.submit_sm(params, (pdu) => {
            if (pdu.command_status === 0) {
              this.log(`SMS sent successfully to ${phoneNumber}, message_id: ${pdu.message_id}`);
              resolve({
                success: true,
                messageId: pdu.message_id
              });
            } else {
              this.log(`Failed to send SMS to ${phoneNumber}, error code: ${pdu.command_status}`);
              reject(new Error(`SMS sending failed with status: ${pdu.command_status}`));
            }
          });
        } catch (err) {
          this.log(`Error during submit_sm: ${err?.message}`);
          reject(err);
        }
      }),
      new Promise((_, reject) =>
        setTimeout(() => {
          this.log(`SMS timeout after ${timeoutMs}ms for ${phoneNumber}`);
          reject(new Error(`SMS gửi bị timeout sau ${timeoutMs / 1000} giây`));
        }, timeoutMs)
      )
    ]);
  }

  async disconnect() {
    if (!this.client) return;

    return Promise.race([
      new Promise((resolve) => {
        try {
          this.client.unbind();
          this.client.once('unbind', () => {
            this.log('Unbound from SMSC');
            this.client.close();
            this.client = null;
            resolve();
          });

          // Fallback nếu unbind event không được trigger
          setTimeout(() => {
            if (this.client) {
              this.log('Force closing SMSC connection');
              this.client.close();
              this.client = null;
            }
            resolve();
          }, 2000);
        } catch (err) {
          this.log(`Error during disconnect: ${err?.message}`);
          if (this.client) {
            this.client.close();
            this.client = null;
          }
          resolve();
        }
      }),
      new Promise((resolve) =>
        setTimeout(() => {
          this.log('Disconnect timeout, force closing');
          if (this.client) {
            this.client.close();
            this.client = null;
          }
          resolve();
        }, 5000)
      )
    ]);
  }
}

class SMSService {
  constructor() {
    this.logs = [];
  }

  // Hàm gửi SMS chính sử dụng SMPP
  async sendSMS(message = 'Test SMS từ Tool Warning', groupName = null) {
    try {
      // Lấy danh sách số điện thoại từ database
      const phoneNumbers = await getActivePhoneNumbers(groupName);

      if (phoneNumbers.length === 0) {
        const errorMsg = groupName
          ? `Không có số điện thoại nào hoạt động trong nhóm '${groupName}'`
          : 'Không có số điện thoại nào hoạt động trong database';
        console.warn(errorMsg);

        const logEntry = {
          timestamp: new Date().toISOString(),
          type: 'WARNING',
          message: errorMsg,
          details: { groupName, phoneCount: 0 }
        };
        this.logs.push(logEntry);

        return { success: false, message: errorMsg, results: [] };
      }

      console.log(`📱 Bắt đầu gửi SMS đến ${phoneNumbers.length} số điện thoại${groupName ? ` trong nhóm '${groupName}'` : ''}...`);

      const results = [];
      const sender = new SMSSender();
      let successCount = 0;
      let errorCount = 0;

      try {
        // Kết nối và bind một lần cho tất cả SMS
        await sender.connect(15000);
        await sender.bind(10000);

        // Gửi SMS đến từng số điện thoại
        for (let i = 0; i < phoneNumbers.length; i++) {
          const phone = phoneNumbers[i];
          const phoneNumber = phone.phone_number;

          try {
            console.log(`📤 Gửi SMS ${i + 1}/${phoneNumbers.length} đến ${phoneNumber}${phone.name ? ` (${phone.name})` : ''}...`);

            const result = await sender.sendSMSMessage(phoneNumber, message, 10000);

            results.push({
              phoneNumber,
              name: phone.name,
              group: phone.group_name,
              success: true,
              messageId: result.messageId
            });

            successCount++;
            console.log(`✅ Gửi thành công đến ${phoneNumber}`);

            // Thêm delay nhỏ giữa các SMS để tránh spam
            if (i < phoneNumbers.length - 1) {
              await new Promise(resolve => setTimeout(resolve, 1000));
            }

          } catch (error) {
            console.error(`❌ Lỗi gửi SMS đến ${phoneNumber}:`, error.message);

            results.push({
              phoneNumber,
              name: phone.name,
              group: phone.group_name,
              success: false,
              error: error.message
            });

            errorCount++;
          }
        }

      } finally {
        // Đảm bảo disconnect sau khi gửi xong
        await sender.disconnect();
      }

      // Log tổng kết
      const summary = `Gửi SMS hoàn tất: ${successCount} thành công, ${errorCount} thất bại / ${phoneNumbers.length} tổng`;
      console.log(`📊 ${summary}`);

      const logEntry = {
        timestamp: new Date().toISOString(),
        type: successCount > 0 ? 'SUCCESS' : 'ERROR',
        message: summary,
        details: {
          groupName,
          total: phoneNumbers.length,
          success: successCount,
          errors: errorCount,
          message: message.substring(0, 50) + (message.length > 50 ? '...' : '')
        }
      };

      this.logs.push(logEntry);

      // Giữ chỉ 100 logs gần nhất trong memory
      if (this.logs.length > 100) {
        this.logs = this.logs.slice(-100);
      }

      return {
        success: successCount > 0,
        message: summary,
        results,
        total: phoneNumbers.length,
        successCount,
        errorCount
      };

    } catch (error) {
      console.error('❌ Lỗi tổng quát khi gửi SMS:', error.message);

      const logEntry = {
        timestamp: new Date().toISOString(),
        type: 'ERROR',
        message: `Lỗi tổng quát khi gửi SMS: ${error.message}`,
        details: { error: error.message, groupName }
      };

      this.logs.push(logEntry);

      if (this.logs.length > 100) {
        this.logs = this.logs.slice(-100);
      }

      throw error;
    }
  }

  // Gửi SMS với message tùy chỉnh (cho cell monitoring)
  async sendSMSWithCustomMessage(message, groupName = null) {
    try {
      console.log('📱 Gửi SMS cảnh báo cell monitoring...');
      const result = await this.sendSMS(message, groupName);
      return result.success ? result.details?.success || 0 : 0;
    } catch (error) {
      console.error('❌ Lỗi gửi SMS cảnh báo:', error.message);
      return 0;
    }
  }

  // Lấy logs từ memory
  getLogs() {
    return this.logs.slice().reverse(); // Trả về logs mới nhất trước
  }

  // Xóa logs
  clearLogs() {
    this.logs = [];
  }

  // Lấy thống kê
  getStats() {
    const total = this.logs.length;
    const success = this.logs.filter(log => log.type === 'SUCCESS').length;
    const errors = this.logs.filter(log => log.type === 'ERROR').length;

    return {
      total,
      success,
      errors,
      successRate: total > 0 ? (success / total * 100).toFixed(2) : 0
    };
  }

  // Hàm gửi SMS đến một số điện thoại cụ thể (để test)
  async sendSingleSMS(phoneNumber, message = 'Test SMS từ Tool Warning') {
    const sender = new SMSSender();
    const maxRetries = 2;
    let retryCount = 0;

    while (retryCount <= maxRetries) {
      try {
        console.log(`Attempting to send SMS to ${phoneNumber} (attempt ${retryCount + 1}/${maxRetries + 1})`);

        // Thêm timeout cho toàn bộ quá trình
        await Promise.race([
          (async () => {
            await sender.connect(10000);
            await sender.bind(10000);
            const result = await sender.sendSMSMessage(phoneNumber, message, 10000);
            await sender.disconnect();
            return result;
          })(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Toàn bộ quá trình SMS bị timeout sau 30 giây')), 30000)
          )
        ]);

        const logEntry = {
          timestamp: new Date().toISOString(),
          type: 'SUCCESS',
          message: `SMS đã được gửi thành công đến ${phoneNumber}`,
          details: { phoneNumber, message: message.substring(0, 50) + '...' }
        };

        this.logs.push(logEntry);

        // Giữ chỉ 100 logs gần nhất trong memory
        if (this.logs.length > 100) {
          this.logs = this.logs.slice(-100);
        }

        console.log(`SMS sent successfully to ${phoneNumber}`);
        return { success: true, phoneNumber, message };

      } catch (error) {
        console.error(`SMS attempt ${retryCount + 1} failed:`, error?.message);

        // Ensure disconnect on error
        try {
          await sender.disconnect();
        } catch (disconnectError) {
          console.error('Error during disconnect:', disconnectError);
        }

        retryCount++;

        if (retryCount > maxRetries) {
          const logEntry = {
            timestamp: new Date().toISOString(),
            type: 'ERROR',
            message: `Lỗi gửi SMS đến ${phoneNumber}: ${error.message}`,
            details: { error: error.message, phoneNumber, retries: maxRetries + 1 }
          };

          this.logs.push(logEntry);

          if (this.logs.length > 100) {
            this.logs = this.logs.slice(-100);
          }

          console.error(`Failed to send SMS after ${maxRetries + 1} attempts:`, error?.message);
          throw error;
        }

        // Wait before retry
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }
  }

  // Test kết nối SMPP
  async testConnection() {
    const sender = new SMSSender();
    try {
      console.log('🔄 Đang test kết nối SMPP...');
      await sender.connect(15000);
      await sender.bind(10000);
      console.log('✅ Kết nối SMPP thành công!');
      await sender.disconnect();
      return true;
    } catch (error) {
      console.error('❌ Lỗi kết nối SMPP:', error.message);
      try {
        await sender.disconnect();
      } catch (disconnectError) {
        console.error('Error during disconnect:', disconnectError);
      }
      throw error;
    }
  }
}

module.exports = new SMSService();
