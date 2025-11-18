const { pool } = require('./config');

// Lấy danh sách số điện thoại hoạt động
async function getActivePhoneNumbers(groupName = null) {
  let conn;
  try {
    conn = await pool.getConnection();
    let query = 'SELECT * FROM phone_numbers WHERE is_active = 1';
    let params = [];
    
    if (groupName) {
      query += ' AND group_name = ?';
      params.push(groupName);
    }
    
    query += ' ORDER BY created_at ASC';
    
    const rows = await conn.query(query, params);
    return rows;
  } catch (err) {
    console.error('Lỗi lấy danh sách số điện thoại:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Lấy tất cả số điện thoại (kể cả không hoạt động)
async function getAllPhoneNumbers() {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query('SELECT * FROM phone_numbers ORDER BY created_at ASC');
    return rows;
  } catch (err) {
    console.error('Lỗi lấy tất cả số điện thoại:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Thêm số điện thoại mới
async function addPhoneNumber(phoneNumber, name = null, groupName = 'default', isActive = true) {
  let conn;
  try {
    conn = await pool.getConnection();
    const result = await conn.query(
      'INSERT INTO phone_numbers (phone_number, name, group_name, is_active) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name), group_name = VALUES(group_name), is_active = VALUES(is_active)',
      [phoneNumber, name, groupName, isActive ? 1 : 0]
    );
    return result.insertId || result.affectedRows;
  } catch (err) {
    console.error('Lỗi thêm số điện thoại:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Cập nhật số điện thoại
async function updatePhoneNumber(id, phoneNumber, name = null, groupName = 'default', isActive = true) {
  let conn;
  try {
    conn = await pool.getConnection();
    const result = await conn.query(
      'UPDATE phone_numbers SET phone_number = ?, name = ?, group_name = ?, is_active = ? WHERE id = ?',
      [phoneNumber, name, groupName, isActive ? 1 : 0, id]
    );
    return result.affectedRows;
  } catch (err) {
    console.error('Lỗi cập nhật số điện thoại:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Xóa số điện thoại
async function deletePhoneNumber(id) {
  let conn;
  try {
    conn = await pool.getConnection();
    const result = await conn.query('DELETE FROM phone_numbers WHERE id = ?', [id]);
    return result.affectedRows;
  } catch (err) {
    console.error('Lỗi xóa số điện thoại:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Kích hoạt/vô hiệu hóa số điện thoại
async function togglePhoneNumberStatus(id, isActive) {
  let conn;
  try {
    conn = await pool.getConnection();
    const result = await conn.query(
      'UPDATE phone_numbers SET is_active = ? WHERE id = ?',
      [isActive ? 1 : 0, id]
    );
    return result.affectedRows;
  } catch (err) {
    console.error('Lỗi cập nhật trạng thái số điện thoại:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Lấy số điện thoại theo nhóm
async function getPhoneNumbersByGroup(groupName) {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(
      'SELECT * FROM phone_numbers WHERE group_name = ? AND is_active = 1 ORDER BY created_at ASC',
      [groupName]
    );
    return rows;
  } catch (err) {
    console.error('Lỗi lấy số điện thoại theo nhóm:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

// Lấy danh sách các nhóm
async function getPhoneGroups() {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(
      'SELECT DISTINCT group_name, COUNT(*) as count FROM phone_numbers WHERE is_active = 1 GROUP BY group_name ORDER BY group_name'
    );
    return rows;
  } catch (err) {
    console.error('Lỗi lấy danh sách nhóm:', err);
    throw err;
  } finally {
    if (conn) conn.release();
  }
}

module.exports = {
  getActivePhoneNumbers,
  getAllPhoneNumbers,
  addPhoneNumber,
  updatePhoneNumber,
  deletePhoneNumber,
  togglePhoneNumberStatus,
  getPhoneNumbersByGroup,
  getPhoneGroups
};
