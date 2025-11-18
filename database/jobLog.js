const { pool } = require('./config');

// Ghi log job execution
async function logJobExecution(jobName, status, message) {
  let conn;
  try {
    conn = await pool.getConnection();
    const result = await conn.query(
      'INSERT INTO job_logs (job_name, status, message) VALUES (?, ?, ?)',
      [jobName, status, message]
    );
    return result.insertId;
  } catch (err) {
    console.error('Lỗi ghi log job:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Lấy logs
async function getJobLogs(limit = 50) {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(
      'SELECT * FROM job_logs ORDER BY executed_at DESC LIMIT ?',
      [limit]
    );
    return rows;
  } catch (err) {
    console.error('Lỗi lấy logs:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Lấy logs theo job name
async function getJobLogsByName(jobName, limit = 50) {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(
      'SELECT * FROM job_logs WHERE job_name = ? ORDER BY executed_at DESC LIMIT ?',
      [jobName, limit]
    );
    return rows;
  } catch (err) {
    console.error('Lỗi lấy logs theo tên job:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Lấy logs theo status
async function getJobLogsByStatus(status, limit = 50) {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(
      'SELECT * FROM job_logs WHERE status = ? ORDER BY executed_at DESC LIMIT ?',
      [status, limit]
    );
    return rows;
  } catch (err) {
    console.error('Lỗi lấy logs theo trạng thái:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Xóa logs cũ
async function cleanOldLogs(daysToKeep = 30) {
  let conn;
  try {
    conn = await pool.getConnection();
    const result = await conn.query(
      'DELETE FROM job_logs WHERE executed_at < DATE_SUB(NOW(), INTERVAL ? DAY)',
      [daysToKeep]
    );
    return result.affectedRows;
  } catch (err) {
    console.error('Lỗi xóa logs cũ:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Lấy thống kê logs
async function getLogStats() {
  let conn;
  try {
    conn = await pool.getConnection();
    
    // Tổng số logs
    const totalResult = await conn.query('SELECT COUNT(*) as total FROM job_logs');
    const total = totalResult[0].total;
    
    // Logs theo status
    const statusResult = await conn.query(
      'SELECT status, COUNT(*) as count FROM job_logs GROUP BY status'
    );
    
    // Logs trong 24h qua
    const recentResult = await conn.query(
      'SELECT COUNT(*) as count FROM job_logs WHERE executed_at >= DATE_SUB(NOW(), INTERVAL 1 DAY)'
    );
    const recent = recentResult[0].count;
    
    return {
      total,
      byStatus: statusResult,
      last24Hours: recent
    };
  } catch (err) {
    console.error('Lỗi lấy thống kê logs:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

module.exports = {
  logJobExecution,
  getJobLogs,
  getJobLogsByName,
  getJobLogsByStatus,
  cleanOldLogs,
  getLogStats
};
