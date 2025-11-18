const mariadb = require('mariadb');
require('dotenv').config();

// Tạo pool kết nối
const pool = mariadb.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'tool_warning',
  connectionLimit: 10,
  acquireTimeout: 30000,
  timeout: 30000
});

// Đóng pool kết nối
function closePool() {
  return pool.end();
}

module.exports = {
  pool,
  closePool
};
