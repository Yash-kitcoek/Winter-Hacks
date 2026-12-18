// reset-demo.mjs - Clean all demo data from DynamoDB tables
import { DynamoDBClient, ScanCommand, DeleteItemCommand } from '@aws-sdk/client-dynamodb';

const client = new DynamoDBClient({ region: process.env.AWS_REGION || 'ap-south-1' });

async function reset() {
  console.log('🧹 Resetting WinterAid demo data...');
  console.log('');

  const tables = [
    { name: process.env.INV, keyName: 'inventoryId', label: 'Inventory' },
    { name: process.env.REQ, keyName: 'requestId', label: 'Requests' },
    { name: process.env.DEL, keyName: 'deliveryId', label: 'Deliveries' }
  ];

  for (const table of tables) {
    if (!table.name) {
      console.log(`⚠️  Skipping ${table.label} (table name not set in environment)`);
      continue;
    }

    try {
      console.log(`📋 Scanning ${table.label} (${table.name})...`);
      const { Items } = await client.send(new ScanCommand({ TableName: table.name }));

      if (!Items || Items.length === 0) {
        console.log(`   ✓ ${table.label} is already empty`);
        continue;
      }

      console.log(`   Found ${Items.length} items to delete`);
      
      for (const item of Items) {
        const key = { [table.keyName]: item[table.keyName] };
        await client.send(new DeleteItemCommand({
          TableName: table.name,
          Key: key
        }));
      }

      console.log(`   ✅ Cleared ${Items.length} items from ${table.label}`);
    } catch (err) {
      console.error(`   ❌ Error clearing ${table.label}:`, err.message);
    }
  }

  console.log('');
  console.log('✅ Reset complete! All demo data removed.');
  console.log('');
  console.log('💡 Next step: Run seed-demo.mjs to populate fresh demo data');
  console.log('   node seed-demo.mjs');
}

// Run reset
reset().catch((err) => {
  console.error('❌ Reset failed:', err);
  process.exit(1);
});
