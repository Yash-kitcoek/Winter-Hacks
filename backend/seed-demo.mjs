// seed-demo.mjs - Seed production-like demo data for WinterAid
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';

const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.AWS_REGION || 'ap-south-1' }));

async function seed() {
  console.log('🌱 Seeding WinterAid demo data...');

  // 1. Add 5 inventory lots from different donation centres
  const inventoryLots = [
    {
      inventoryId: 'INV-DEMO-1',
      donorName: 'Delhi Central Library',
      itemType: 'Blankets',
      totalQty: 150,
      availableQty: 150,
      reservedQty: 0,
      deliveredQty: 0,
      lat: 28.6139,
      lon: 77.2090,
      location: 'Connaught Place, Delhi',
      createdAt: Date.now(),
      createdBy: 'centre@example.com'
    },
    {
      inventoryId: 'INV-DEMO-2',
      donorName: 'Pitampura Community Centre',
      itemType: 'Winter Jackets',
      totalQty: 80,
      availableQty: 80,
      reservedQty: 0,
      deliveredQty: 0,
      lat: 28.7041,
      lon: 77.1025,
      location: 'Pitampura, Delhi',
      createdAt: Date.now(),
      createdBy: 'centre@example.com'
    },
    {
      inventoryId: 'INV-DEMO-3',
      donorName: 'Dwarka Sports Complex',
      itemType: 'Blankets',
      totalQty: 200,
      availableQty: 200,
      reservedQty: 0,
      deliveredQty: 0,
      lat: 28.5921,
      lon: 77.0460,
      location: 'Dwarka Sector 12',
      createdAt: Date.now(),
      createdBy: 'centre@example.com'
    },
    {
      inventoryId: 'INV-DEMO-4',
      donorName: 'Rohini Red Cross',
      itemType: 'Sleeping Bags',
      totalQty: 50,
      availableQty: 50,
      reservedQty: 0,
      deliveredQty: 0,
      lat: 28.7496,
      lon: 77.0672,
      location: 'Rohini Sector 7',
      createdAt: Date.now(),
      createdBy: 'centre@example.com'
    },
    {
      inventoryId: 'INV-DEMO-5',
      donorName: 'Vasant Kunj Mall',
      itemType: 'Blankets',
      totalQty: 100,
      availableQty: 100,
      reservedQty: 0,
      deliveredQty: 0,
      lat: 28.5244,
      lon: 77.1587,
      location: 'Vasant Kunj',
      createdAt: Date.now(),
      createdBy: 'centre@example.com'
    }
  ];

  // 2. Add 8 shelter requests with varying urgency
  const baseTime = Date.now();
  const requests = [
    {
      requestId: 'REQ-DEMO-1',
      shelterName: 'Old Delhi Night Shelter',
      itemType: 'Blankets',
      requestedQty: 120,
      openQty: 120,
      fulfilledQty: 0,
      urgency: 'CRITICAL',
      lat: 28.6507,
      lon: 77.2334,
      location: 'Chandni Chowk',
      createdAt: baseTime - 7200000, // 2 hours ago
      waitingSince: baseTime - 7200000,
      createdBy: 'shelter@example.com'
    },
    {
      requestId: 'REQ-DEMO-2',
      shelterName: 'Yamuna Bank Shelter',
      itemType: 'Winter Jackets',
      requestedQty: 60,
      openQty: 60,
      fulfilledQty: 0,
      urgency: 'HIGH',
      lat: 28.6208,
      lon: 77.2888,
      location: 'Yamuna Bank',
      createdAt: baseTime - 5400000, // 1.5 hours ago
      waitingSince: baseTime - 5400000,
      createdBy: 'shelter@example.com'
    },
    {
      requestId: 'REQ-DEMO-3',
      shelterName: 'Anand Vihar Shelter',
      itemType: 'Blankets',
      requestedQty: 80,
      openQty: 80,
      fulfilledQty: 0,
      urgency: 'MEDIUM',
      lat: 28.6469,
      lon: 77.3156,
      location: 'Anand Vihar',
      createdAt: baseTime - 3600000, // 1 hour ago
      waitingSince: baseTime - 3600000,
      createdBy: 'shelter@example.com'
    },
    {
      requestId: 'REQ-DEMO-4',
      shelterName: 'Nizamuddin Railway Shelter',
      itemType: 'Sleeping Bags',
      requestedQty: 40,
      openQty: 40,
      fulfilledQty: 0,
      urgency: 'CRITICAL',
      lat: 28.5878,
      lon: 77.2507,
      location: 'Nizamuddin',
      createdAt: baseTime - 10800000, // 3 hours ago (oldest CRITICAL)
      waitingSince: baseTime - 10800000,
      createdBy: 'shelter@example.com'
    },
    {
      requestId: 'REQ-DEMO-5',
      shelterName: 'Kashmere Gate Shelter',
      itemType: 'Blankets',
      requestedQty: 100,
      openQty: 100,
      fulfilledQty: 0,
      urgency: 'HIGH',
      lat: 28.6679,
      lon: 77.2273,
      location: 'Kashmere Gate',
      createdAt: baseTime - 1800000, // 30 min ago
      waitingSince: baseTime - 1800000,
      createdBy: 'shelter@example.com'
    },
    {
      requestId: 'REQ-DEMO-6',
      shelterName: 'Mayur Vihar Shelter',
      itemType: 'Blankets',
      requestedQty: 50,
      openQty: 50,
      fulfilledQty: 0,
      urgency: 'LOW',
      lat: 28.6079,
      lon: 77.2983,
      location: 'Mayur Vihar Phase 1',
      createdAt: baseTime - 900000, // 15 min ago
      waitingSince: baseTime - 900000,
      createdBy: 'shelter@example.com'
    },
    {
      requestId: 'REQ-DEMO-7',
      shelterName: 'Janakpuri West Shelter',
      itemType: 'Winter Jackets',
      requestedQty: 30,
      openQty: 30,
      fulfilledQty: 0,
      urgency: 'MEDIUM',
      lat: 28.6219,
      lon: 77.0855,
      location: 'Janakpuri',
      createdAt: baseTime - 2700000, // 45 min ago
      waitingSince: baseTime - 2700000,
      createdBy: 'shelter@example.com'
    },
    {
      requestId: 'REQ-DEMO-8',
      shelterName: 'Lajpat Nagar Shelter',
      itemType: 'Blankets',
      requestedQty: 70,
      openQty: 70,
      fulfilledQty: 0,
      urgency: 'HIGH',
      lat: 28.5678,
      lon: 77.2434,
      location: 'Lajpat Nagar',
      createdAt: baseTime - 4500000, // 1.25 hours ago
      waitingSince: baseTime - 4500000,
      createdBy: 'shelter@example.com'
    }
  ];

  // Insert into DynamoDB
  console.log(`📦 Inserting ${inventoryLots.length} inventory lots...`);
  for (const lot of inventoryLots) {
    await client.send(new PutCommand({
      TableName: process.env.INV,
      Item: lot
    }));
  }

  console.log(`📋 Inserting ${requests.length} shelter requests...`);
  for (const req of requests) {
    await client.send(new PutCommand({
      TableName: process.env.REQ,
      Item: req
    }));
  }

  console.log('');
  console.log('✅ Demo data seeded successfully!');
  console.log('');
  console.log('📊 Summary:');
  console.log(`   ${inventoryLots.length} inventory lots (580 total items)`);
  console.log(`   ${requests.length} shelter requests (550 total demand)`);
  console.log('');
  console.log('🎯 Expected Matching Behavior:');
  console.log('   • Nizamuddin Railway Shelter (CRITICAL, 40 Sleeping Bags, oldest) → Rank #1 for Sleeping Bags');
  console.log('   • Old Delhi Night Shelter (CRITICAL, 120 Blankets) → Rank #1 for Blankets');
  console.log('   • Kashmere Gate (HIGH, 100 Blankets) → Rank #2 for Blankets');
  console.log('   • Mayur Vihar (LOW, 50 Blankets) → Rank last');
  console.log('');
  console.log('🧪 Race Condition Test Setup:');
  console.log('   • Use INV-DEMO-1 (150 Blankets)');
  console.log('   • Two volunteers claim 50 each from 100 available');
  console.log('   • Expected: 1 succeeds (201), 1 fails (409 Conflict)');
  console.log('');
}

// Run seeding
seed().catch((err) => {
  console.error('❌ Seeding failed:', err);
  process.exit(1);
});
