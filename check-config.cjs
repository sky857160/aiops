const Database = require('better-sqlite3');
const db = new Database('./data/aiops.db');

// 获取主机配置
const configs = db.prepare('SELECT id, name, config FROM host_widget_configs').all();
console.log('=== 主机配置 ===');
configs.forEach(c => {
  const config = JSON.parse(c.config);
  console.log(`${c.name}: hostGroupIds = ${JSON.stringify(config.hostGroupIds)}`);
});

// 获取主机组ID
console.log('\n=== 主机组 ===');
const groups = db.prepare('SELECT groupid, name FROM host_groups LIMIT 10').all();
groups.forEach(g => console.log(`groupid: ${g.groupid}, name: ${g.name}`));

// 获取主机的groups字段
console.log('\n=== 主机数据示例 ===');
const hosts = db.prepare('SELECT hostid, name FROM hosts LIMIT 5').all();
console.log('主机数量:', hosts.length);