const FTP = require('basic-ftp');
const { PassThrough } = require('stream');

const client = new FTP.Client();
client.ftp.verbose = false;

const config = {
  host: process.env.FTP_HOST || '10.51.44.231',
  user: process.env.FTP_USER || 'ftpuser',
  password: process.env.FTP_PASSWORD || 'ftppassword',
  port: process.env.FTP_PORT || 21,
  secure: process.env.FTP_SECURE === 'true',
};

let connected = false;

async function connect() {
  if (connected) return;
  try {
    await client.access(config);
    connected = true;
    console.log('✅ FTP connected');
  } catch (err) {
    client.close();
    connected = false;
    console.error('❌ FTP connect error:', err);
    throw err;
  }
}

async function list(path = '/') {
  if (!connected) await connect();
  return await client.list(path);
}

async function downloadFile(remotePath, localPath) {
  if (!connected) await connect();
  return await client.downloadTo(localPath, remotePath);
}

async function downloadStream(remotePath, outputStream) {
  if (!connected) await connect();
  try {
    await client.downloadTo(outputStream, remotePath);
    console.log(`📥 Streamed file from FTP: ${remotePath}`);
  } catch (err) {
    console.error('❌ FTP stream error:', err);
    throw err;
  }
}

async function close() {
  if (connected) {
    client.close();
    connected = false;
    console.log('🔒 FTP connection closed');
  }
}

module.exports = {
  connect,
  list,
  downloadFile,
  downloadStream,
  close,
};
