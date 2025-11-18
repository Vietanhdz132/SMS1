const { pool } = require('./config');

/**
 * Lấy tất cả các cấu hình giám sát cell
 */
async function getAllCellConfigs() {
    let conn;
    try {
        conn = await pool.getConnection();
        const rows = await conn.query('SELECT * FROM cell_monitor_configs ORDER BY cell_name');
        return rows;
    } catch (error) {
        console.error('❌ Lỗi lấy danh sách cấu hình cell:', error.message);
        throw error;
    } finally {
        if (conn) conn.release();
    }
}

/**
 * Lấy các cấu hình cell đang hoạt động
 */
async function getActiveCellConfigs() {
    let conn;
    try {
        conn = await pool.getConnection();
        const rows = await conn.query('SELECT * FROM cell_monitor_configs WHERE is_active = 1 ORDER BY cell_name');
        return rows;
    } catch (error) {
        console.error('❌ Lỗi lấy danh sách cấu hình cell hoạt động:', error.message);
        throw error;
    } finally {
        if (conn) conn.release();
    }
}

/**
 * Thêm cấu hình giám sát cell mới
 */
async function addCellConfig(cellName, dbmThreshold = -115, description = null) {
    let conn;
    try {
        conn = await pool.getConnection();
        const result = await conn.query(
            'INSERT INTO cell_monitor_configs (cell_name, dbm_threshold, description) VALUES (?, ?, ?)',
            [cellName, dbmThreshold, description]
        );
        return result.insertId;
    } catch (error) {
        console.error('❌ Lỗi thêm cấu hình cell:', error.message);
        throw error;
    } finally {
        if (conn) conn.release();
    }
}

/**
 * Cập nhật cấu hình giám sát cell
 */
async function updateCellConfig(id, updates) {
    let conn;
    try {
        conn = await pool.getConnection();

        const fields = [];
        const values = [];

        if (updates.cell_name !== undefined) {
            fields.push('cell_name = ?');
            values.push(updates.cell_name);
        }
        if (updates.dbm_threshold !== undefined) {
            fields.push('dbm_threshold = ?');
            values.push(updates.dbm_threshold);
        }
        if (updates.description !== undefined) {
            fields.push('description = ?');
            values.push(updates.description);
        }
        if (updates.is_active !== undefined) {
            fields.push('is_active = ?');
            values.push(updates.is_active);
        }

        if (fields.length === 0) {
            throw new Error('Không có trường nào để cập nhật');
        }

        values.push(id);
        const query = `UPDATE cell_monitor_configs SET ${fields.join(', ')} WHERE id = ?`;

        const result = await conn.query(query, values);
        return result.affectedRows > 0;
    } catch (error) {
        console.error('❌ Lỗi cập nhật cấu hình cell:', error.message);
        throw error;
    } finally {
        if (conn) conn.release();
    }
}

/**
 * Xóa cấu hình giám sát cell
 */
async function deleteCellConfig(id) {
    let conn;
    try {
        conn = await pool.getConnection();
        const result = await conn.query('DELETE FROM cell_monitor_configs WHERE id = ?', [id]);
        return result.affectedRows > 0;
    } catch (error) {
        console.error('❌ Lỗi xóa cấu hình cell:', error.message);
        throw error;
    } finally {
        if (conn) conn.release();
    }
}

/**
 * Bật/tắt giám sát cell
 */
async function toggleCellConfig(id) {
    let conn;
    try {
        conn = await pool.getConnection();
        const result = await conn.query(
            'UPDATE cell_monitor_configs SET is_active = !is_active WHERE id = ?',
            [id]
        );
        return result.affectedRows > 0;
    } catch (error) {
        console.error('❌ Lỗi thay đổi trạng thái cấu hình cell:', error.message);
        throw error;
    } finally {
        if (conn) conn.release();
    }
}

/**
 * Lưu dữ liệu cell mới
 */
async function saveCellData(cellName, time, dbmValue, otherData = {}) {
    let conn;
    try {
        conn = await pool.getConnection();
        const result = await conn.query(
            'INSERT INTO cell_data (cell_name, time, dbm_value, other_data) VALUES (?, ?, ?, ?)',
            [cellName, time, dbmValue, JSON.stringify(otherData)]
        );
        return result.insertId;
    } catch (error) {
        console.error('❌ Lỗi lưu dữ liệu cell:', error.message);
        throw error;
    } finally {
        if (conn) conn.release();
    }
}

/**
 * Lấy dữ liệu cell theo khoảng thời gian
 */
async function getCellData(cellName = null, startTime = null, endTime = null, limit = 100) {
    let conn;
    try {
        conn = await pool.getConnection();

        let query = 'SELECT * FROM cell_data WHERE 1=1';
        const params = [];

        if (cellName) {
            query += ' AND cell_name = ?';
            params.push(cellName);
        }

        if (startTime) {
            query += ' AND time >= ?';
            params.push(startTime);
        }

        if (endTime) {
            query += ' AND time <= ?';
            params.push(endTime);
        }

        query += ' ORDER BY time DESC LIMIT ?';
        params.push(limit);

        const rows = await conn.query(query, params);
        return rows.map(row => ({
            ...row,
            other_data: row.other_data ? JSON.parse(row.other_data) : {}
        }));
    } catch (error) {
        console.error('❌ Lỗi lấy dữ liệu cell:', error.message);
        throw error;
    } finally {
        if (conn) conn.release();
    }
}

/**
 * Kiểm tra các cell vượt ngưỡng dBm và cần gửi SMS
 */
async function checkThresholdViolations() {
    let conn;
    try {
        conn = await pool.getConnection();

        const query = `
      SELECT 
        cd.cell_name,
        cd.time,
        cd.dbm_value,
        cmc.description
      FROM cell_data cd
      INNER JOIN cell_monitor_configs cmc ON cd.cell_name = cmc.cell_name
      WHERE cmc.is_active = 1 
        AND cd.dbm_value > cmc.dbm_threshold
        AND cd.time >= DATE_SUB(NOW(), INTERVAL 1 HOUR)
        AND cd.is_notified = 0
      ORDER BY cd.time DESC
    `;

        const rows = await conn.query(query);
        return rows;
    } catch (error) {
        console.error('❌ Lỗi kiểm tra ngưỡng dBm:', error.message);
        throw error;
    } finally {
        if (conn) conn.release();
    }
}

/**
 * Đánh dấu đã gửi thông báo cho các bản ghi
 */
async function markAsNotified(cellDataIds) {
    let conn;
    try {
        conn = await pool.getConnection();

        if (cellDataIds.length === 0) return;

        const placeholders = cellDataIds.map(() => '?').join(',');
        const query = `UPDATE cell_data SET is_notified = 1 WHERE id IN (${placeholders})`;

        const result = await conn.query(query, cellDataIds);
        return result.affectedRows;
    } catch (error) {
        console.error('❌ Lỗi đánh dấu đã thông báo:', error.message);
        throw error;
    } finally {
        if (conn) conn.release();
    }
}

/**
 * Xóa dữ liệu cell cũ (giữ lại dữ liệu trong X ngày)
 */
async function cleanOldCellData(daysToKeep = 30) {
    let conn;
    try {
        conn = await pool.getConnection();
        const result = await conn.query(
            'DELETE FROM cell_data WHERE time < DATE_SUB(NOW(), INTERVAL ? DAY)',
            [daysToKeep]
        );
        return result.affectedRows;
    } catch (error) {
        console.error('❌ Lỗi xóa dữ liệu cell cũ:', error.message);
        throw error;
    } finally {
        if (conn) conn.release();
    }
}

module.exports = {
    getAllCellConfigs,
    getActiveCellConfigs,
    addCellConfig,
    updateCellConfig,
    deleteCellConfig,
    toggleCellConfig,
    saveCellData,
    getCellData,
    checkThresholdViolations,
    markAsNotified,
    cleanOldCellData
};
