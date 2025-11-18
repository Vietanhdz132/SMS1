// Database modules
const { initializeDatabase } = require('./init');
const { closePool } = require('./config');
const cronConfig = require('./cronConfig');
const phoneNumber = require('./phoneNumber');
const jobLog = require('./jobLog');
const cellMonitor = require('./cellMonitor');

// Export all database functions with organized structure
module.exports = {
  // Database initialization
  initializeDatabase,
  closePool,
  
  // Cron configuration management
  cronConfig: {
    getAll: cronConfig.getCronConfigs,
    getActive: cronConfig.getActiveCronConfigs,
    getAllConfigs: cronConfig.getAllCronConfigs,
    update: cronConfig.updateCronConfig,
    add: cronConfig.addCronConfig,
    delete: cronConfig.deleteCronConfig
  },
  
  // Phone number management
  phoneNumber: {
    getActive: phoneNumber.getActivePhoneNumbers,
    getAll: phoneNumber.getAllPhoneNumbers,
    getByGroup: phoneNumber.getPhoneNumbersByGroup,
    getGroups: phoneNumber.getPhoneGroups,
    add: phoneNumber.addPhoneNumber,
    update: phoneNumber.updatePhoneNumber,
    delete: phoneNumber.deletePhoneNumber,
    toggleStatus: phoneNumber.togglePhoneNumberStatus
  },
  
  // Job logging
  jobLog: {
    log: jobLog.logJobExecution,
    getLogs: jobLog.getJobLogs,
    getByName: jobLog.getJobLogsByName,
    getByStatus: jobLog.getJobLogsByStatus,
    cleanOld: jobLog.cleanOldLogs,
    getStats: jobLog.getLogStats
  },

  // Cell monitoring
  cellMonitor: {
    getAllConfigs: cellMonitor.getAllCellConfigs,
    getActiveConfigs: cellMonitor.getActiveCellConfigs,
    addConfig: cellMonitor.addCellConfig,
    updateConfig: cellMonitor.updateCellConfig,
    deleteConfig: cellMonitor.deleteCellConfig,
    toggleConfig: cellMonitor.toggleCellConfig,
    saveData: cellMonitor.saveCellData,
    getData: cellMonitor.getCellData,
    checkThresholds: cellMonitor.checkThresholdViolations,
    markNotified: cellMonitor.markAsNotified,
    cleanOldData: cellMonitor.cleanOldCellData
  },
  
  // Backward compatibility - export individual functions
  getCronConfigs: cronConfig.getCronConfigs,
  updateCronConfig: cronConfig.updateCronConfig,
  getActiveCronConfigs: cronConfig.getActiveCronConfigs,
  getAllCronConfigs: cronConfig.getAllCronConfigs,
  logJobExecution: jobLog.logJobExecution,
  getJobLogs: jobLog.getJobLogs,
  addCronConfig: cronConfig.addCronConfig,
  deleteCronConfig: cronConfig.deleteCronConfig,
  getActivePhoneNumbers: phoneNumber.getActivePhoneNumbers,
  getAllPhoneNumbers: phoneNumber.getAllPhoneNumbers,
  addPhoneNumber: phoneNumber.addPhoneNumber,
  updatePhoneNumber: phoneNumber.updatePhoneNumber,
  deletePhoneNumber: phoneNumber.deletePhoneNumber,
  togglePhoneNumberStatus: phoneNumber.togglePhoneNumberStatus,
  getPhoneNumbersByGroup: phoneNumber.getPhoneNumbersByGroup,

  // Cell monitoring backward compatibility
  getAllCellConfigs: cellMonitor.getAllCellConfigs,
  getActiveCellConfigs: cellMonitor.getActiveCellConfigs,
  addCellConfig: cellMonitor.addCellConfig,
  updateCellConfig: cellMonitor.updateCellConfig,
  deleteCellConfig: cellMonitor.deleteCellConfig,
  toggleCellConfig: cellMonitor.toggleCellConfig,
  saveCellData: cellMonitor.saveCellData,
  getCellData: cellMonitor.getCellData,
  checkThresholdViolations: cellMonitor.checkThresholdViolations,
  markAsNotified: cellMonitor.markAsNotified,
  cleanOldCellData: cellMonitor.cleanOldCellData
};
