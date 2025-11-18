const { pool } = require('./config');

// Lấy tất cả cấu hình cron job
async function getCronConfigs() {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query('SELECT * FROM cron_configs ORDER BY id');
    return rows;
  } catch (err) {
    console.error('Lỗi lấy cấu hình cron:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Cập nhật cấu hình cron job
async function updateCronConfig(id, name, schedule, isActive) {
  let conn;
  try {
    conn = await pool.getConnection();
    const result = await conn.query(
      'UPDATE cron_configs SET name = ?, schedule = ?, isActive = ? WHERE id = ?',
      [name, schedule, isActive ? 1 : 0, id]
    );
    return result.affectedRows;
  } catch (err) {
    console.error('Lỗi cập nhật cấu hình cron:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Lấy cấu hình cron job đang hoạt động
async function getActiveCronConfigs() {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query('SELECT * FROM cron_configs WHERE isActive = 1 ORDER BY id');
    return rows;
  } catch (err) {
    console.error('Lỗi lấy cấu hình cron hoạt động:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Lấy tất cả cấu hình cron job (để giám sát thay đổi)
async function getAllCronConfigs() {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query('SELECT * FROM cron_configs ORDER BY id');
    return rows;
  } catch (err) {
    console.error('Lỗi lấy cấu hình cron hoạt động:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Thêm cấu hình cron job mới
async function addCronConfig(name, schedule, isActive = true) {
  let conn;
  try {
    conn = await pool.getConnection();
    const result = await conn.query(
      'INSERT INTO cron_configs (name, schedule, isActive) VALUES (?, ?, ?)',
      [name, schedule, isActive ? 1 : 0]
    );
    return result.insertId;
  } catch (err) {
    console.error('Lỗi thêm cấu hình cron:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Xóa cấu hình cron job
async function deleteCronConfig(id) {
  let conn;
  try {
    conn = await pool.getConnection();
    const result = await conn.query('DELETE FROM cron_configs WHERE id = ?', [id]);
    return result.affectedRows;
  } catch (err) {
    console.error('Lỗi xóa cấu hình cron:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

module.exports = {
  getCronConfigs,
  updateCronConfig,
  getActiveCronConfigs,
  getAllCronConfigs,
  addCronConfig,
  deleteCronConfig
};
