/**
 * Test file để kiểm tra database module structure
 * Chạy: node database/test.js
 */

const db = require('./index');

async function testDatabaseModules() {
  try {
    console.log('🧪 Testing database modules...\n');
    
    // Test namespace structure
    console.log('✅ Testing namespace structure:');
    console.log('- cronConfig methods:', Object.keys(db.cronConfig));
    console.log('- phoneNumber methods:', Object.keys(db.phoneNumber));
    console.log('- jobLog methods:', Object.keys(db.jobLog));
    console.log('');
    
    // Test backward compatibility
    console.log('✅ Testing backward compatibility:');
    const oldStyleFunctions = [
      'getCronConfigs',
      'getActiveCronConfigs', 
      'getActivePhoneNumbers',
      'logJobExecution'
    ];
    
    oldStyleFunctions.forEach(funcName => {
      if (typeof db[funcName] === 'function') {
        console.log(`- ${funcName}: ✓`);
      } else {
        console.log(`- ${funcName}: ✗`);
      }
    });
    
    console.log('\n🎉 Database module structure test completed successfully!');
    
  } catch (error) {
    console.error('❌ Test failed:', error);
  }
}

// Run test if this file is executed directly
if (require.main === module) {
  testDatabaseModules();
}

module.exports = { testDatabaseModules };
