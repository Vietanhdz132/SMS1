const { pool } = require('./config');

// Khởi tạo database và tạo bảng
async function initializeDatabase() {
  let conn;
  try {
    conn = await pool.getConnection();
    console.log('Đã kết nối MariaDB thành công.');

    // Tạo bảng cấu hình cron job
    await conn.query(`
      CREATE TABLE IF NOT EXISTS cron_configs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        schedule VARCHAR(50) NOT NULL,
        isActive TINYINT(1) DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    // Tạo bảng logs
    await conn.query(`
      CREATE TABLE IF NOT EXISTS job_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        job_name VARCHAR(255) NOT NULL,
        status VARCHAR(50) NOT NULL,
        message TEXT,
        executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Tạo bảng danh sách số điện thoại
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

    // Tạo bảng cấu hình giám sát cell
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

    // Tạo bảng dữ liệu cell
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

    // Tạo bảng cấu hình ngưỡng interference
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

    // Khởi tạo dữ liệu mặc định
    await initializeDefaultData(conn);

  } catch (err) {
    console.error('Lỗi khởi tạo database:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Khởi tạo dữ liệu mặc định
async function initializeDefaultData(conn) {
  // Kiểm tra và thêm dữ liệu mặc định cho cron_configs
  console.log('🔍 Kiểm tra dữ liệu cron_configs hiện tại...');
  const rows = await conn.query('SELECT COUNT(*) as count FROM cron_configs');
  const count = rows[0].count;

  console.log(`📊 Số lượng cron config hiện tại: ${count}`);

  if (count == 0) {
    console.log('🔧 Tạo cấu hình cron job mặc định...');

    const defaultConfigs = [
      { name: 'Job 6h sáng', schedule: '0 6 * * *', isActive: 1 },
      { name: 'Job 12h trưa', schedule: '0 12 * * *', isActive: 1 },
      { name: 'Job 6h tối', schedule: '0 18 * * *', isActive: 1 }
    ];

    for (const config of defaultConfigs) {
      console.log(`➕ Thêm cron job: ${config.name} với lịch trình ${config.schedule}`);
      const result = await conn.query(
        'INSERT INTO cron_configs (name, schedule, isActive) VALUES (?, ?, ?)',
        [config.name, config.schedule, config.isActive]
      );
      console.log(`✓ Đã thêm cron job ${config.name} với ID: ${result.insertId}`);
    }

    // Kiểm tra lại sau khi thêm
    const checkRows = await conn.query('SELECT COUNT(*) as count FROM cron_configs');
    const newCount = checkRows[0].count;
    console.log(`✅ Đã thêm ${newCount} cấu hình cron job mặc định.`);

  } else {
    console.log(`ℹ️  Database đã có ${count} cấu hình cron job, bỏ qua tạo mặc định`);

    // Hiển thị các cron job hiện tại để debug
    const existingConfigs = await conn.query('SELECT id, name, schedule, isActive FROM cron_configs');
    console.log('📋 Các cron job hiện tại:');
    existingConfigs.forEach(config => {
      console.log(`   - ID: ${config.id}, Tên: ${config.name}, Lịch: ${config.schedule}, Hoạt động: ${config.isActive ? 'Có' : 'Không'}`);
    });
  }

  // Kiểm tra và thêm dữ liệu mẫu cho phone_numbers
  const phoneRows = await conn.query('SELECT COUNT(*) as count FROM phone_numbers');
  const phoneCount = phoneRows[0].count;

  if (phoneCount == 0) {
    console.log('🔧 Tạo danh sách số điện thoại mẫu...');

    const defaultPhones = [
      { phone_number: '84931812693', name: 'Nguyễn Ngọc Chiến', group_name: 'default', is_active: 1 },
    ];

    for (const phone of defaultPhones) {
      await conn.query(
        'INSERT INTO phone_numbers (phone_number, name, group_name, is_active) VALUES (?, ?, ?, ?)',
        [phone.phone_number, phone.name, phone.group_name, phone.is_active]
      );
    }

    console.log('✅ Đã thêm danh sách số điện thoại mẫu.');
  } else {
    console.log(`ℹ️  Database đã có ${phoneCount} số điện thoại, bỏ qua tạo mẫu`);
  }

  // Kiểm tra và thêm dữ liệu mẫu cho cell_monitor_configs
  const cellRows = await conn.query('SELECT COUNT(*) as count FROM cell_monitor_configs');
  const cellCount = cellRows[0].count;

  if (cellCount == 0) {
    console.log('🔧 Tạo cấu hình giám sát cell mẫu...');

    const defaultCellConfigs = [
      { cell_name: 'HT_THA_BAC_CAY_M4BA', description: 'Cell HT THA BAC CAY M4BA - Ngưỡng cảnh báo SMS tại -115 dBm' },
      { cell_name: 'HT_HTH_THACH_LINH_3_M4BA', description: 'Cell HT HTH THACH LINH 3 M4BA - Ngưỡng cảnh báo SMS tại -115 dBm' },
      { cell_name: 'HT_HLH_BAC_HONG_M4BA', description: 'Cell HT HLH BAC HONG M4BA - Ngưỡng cảnh báo SMS tại -115 dBm' },
      { cell_name: 'HT_HTH_XO_VIET_NGHE_TINH_M4BA', description: 'Cell HT HTH XO VIET NGHE TINH M4BA - Ngưỡng cảnh báo SMS tại -115 dBm' },
      { cell_name: 'HT_CLC_THIEN_LOC_M4BA', description: 'Cell HT CLC THIEN LOC M4BA - Ngưỡng cảnh báo SMS tại -115 dBm' },
      { cell_name: 'HT_TEST_CELL_01', description: 'Cell test 01 - Ngưỡng cảnh báo SMS tại -115 dBm' },
      { cell_name: 'HT_TEST_CELL_02', description: 'Cell test 02 - Ngưỡng cảnh báo SMS tại -115 dBm' }
    ];

    for (const cellConfig of defaultCellConfigs) {
      await conn.query(
        'INSERT INTO cell_monitor_configs (cell_name, description, is_active) VALUES (?, ?, ?)',
        [cellConfig.cell_name, cellConfig.description, 1]
      );
    }

    console.log('✅ Đã thêm cấu hình giám sát cell mẫu.');
  } else {
    console.log(`ℹ️  Database đã có ${cellCount} cấu hình cell, bỏ qua tạo mẫu`);
  }

  // Kiểm tra và thêm dữ liệu mặc định cho interference_threshold_config
  const thresholdRows = await conn.query('SELECT COUNT(*) as count FROM interference_threshold_config');
  const thresholdCount = thresholdRows[0].count;

  if (thresholdCount == 0) {
    console.log('🔧 Tạo cấu hình ngưỡng interference mặc định...');

    const defaultThresholds = [
      { 
        config_name: 'DEFAULT_SMS_THRESHOLD', 
        threshold_value: -115.00, 
        description: 'Ngưỡng mặc định để gửi SMS cảnh báo khi interference vượt quá -115 dBm',
        is_active: 1 
      }
    ];

    for (const threshold of defaultThresholds) {
      await conn.query(
        'INSERT INTO interference_threshold_config (config_name, threshold_value, description, is_active) VALUES (?, ?, ?, ?)',
        [threshold.config_name, threshold.threshold_value, threshold.description, threshold.is_active]
      );
    }

    console.log('✅ Đã thêm cấu hình ngưỡng interference mặc định.');
  } else {
    console.log(`ℹ️  Database đã có ${thresholdCount} cấu hình ngưỡng, bỏ qua tạo mặc định`);
  }
}

module.exports = {
  initializeDatabase,
  setupDatabase: initializeDatabase
};