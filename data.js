// MOCK DATA ONLY - no real customer information.
const DAY = 86400000;
const now = Date.now();
const monthsAgo = (m) => new Date(now - m * 30.4 * DAY).toISOString().slice(0, 10);

const products = [
  { serial: 'MB2024A001', name: 'Galaxy-style Smartphone X5', category: 'Mobile', purchaseDate: monthsAgo(5), warrantyMonths: 12 },
  { serial: 'MB2023B014', name: 'Smartphone S3 Pro', category: 'Mobile', purchaseDate: monthsAgo(20), warrantyMonths: 12 },
  { serial: 'TV2024C007', name: 'QLED Smart TV 55"', category: 'Television', purchaseDate: monthsAgo(8), warrantyMonths: 24 },
  { serial: 'TV2021D112', name: 'LED TV 43"', category: 'Television', purchaseDate: monthsAgo(40), warrantyMonths: 24 },
  { serial: 'RF2024E033', name: 'Double Door Refrigerator 253L', category: 'Refrigerator', purchaseDate: monthsAgo(14), warrantyMonths: 12 },
  { serial: 'WM2023F045', name: 'Front Load Washing Machine 7kg', category: 'Washing Machine', purchaseDate: monthsAgo(11), warrantyMonths: 24 },
  { serial: 'AC2024G058', name: 'Inverter Split AC 1.5 Ton', category: 'Air Conditioner', purchaseDate: monthsAgo(3), warrantyMonths: 12 },
  { serial: 'AC2022H071', name: 'Window AC 1 Ton', category: 'Air Conditioner', purchaseDate: monthsAgo(30), warrantyMonths: 12 }
];

const STAGES = ['Registered', 'Pickup scheduled', 'In service', 'Repaired', 'Delivered'];

const claims = [
  { id: 'CLM-1001', serial: 'TV2024C007', issue: 'Display lines after power cut', name: 'Demo Customer', baseStage: 2, frozen: true, createdAt: now - 2 * DAY },
  { id: 'CLM-1002', serial: 'MB2024A001', issue: 'Battery drains very fast', name: 'Demo Customer', baseStage: 4, frozen: true, createdAt: now - 6 * DAY }
];

const centers = [
  { name: 'CareHub Service - T. Nagar', city: 'Chennai', pincode: '600017', address: '45, Usman Road, T. Nagar', phone: '044-4000-1001', hours: '9:30 AM - 7:00 PM' },
  { name: 'CareHub Service - Adyar', city: 'Chennai', pincode: '600020', address: '12, Lattice Bridge Road, Adyar', phone: '044-4000-1002', hours: '9:30 AM - 7:00 PM' },
  { name: 'CareHub Service - Anna Nagar', city: 'Chennai', pincode: '600040', address: '3rd Avenue, Anna Nagar', phone: '044-4000-1003', hours: '10:00 AM - 7:00 PM' },
  { name: 'CareHub Service - Coimbatore', city: 'Coimbatore', pincode: '641002', address: 'Avinashi Road, Peelamedu', phone: '0422-4000-1004', hours: '10:00 AM - 6:30 PM' },
  { name: 'CareHub Service - Madurai', city: 'Madurai', pincode: '625001', address: 'West Masi Street', phone: '0452-4000-1005', hours: '10:00 AM - 6:30 PM' },
  { name: 'CareHub Service - Bengaluru', city: 'Bengaluru', pincode: '560001', address: 'MG Road', phone: '080-4000-1006', hours: '9:30 AM - 7:00 PM' }
];

const policy = `
WARRANTY POLICY (demo):
- Covered: manufacturing defects, internal component failure, display faults not caused by impact.
- Not covered: physical damage, liquid damage, unauthorized repair, cosmetic wear, damage from power surges without a stabilizer.
- Standard warranty: Mobile 12 months, TV 24 months, Refrigerator 12 months (compressor 10 years), Washing machine 24 months, AC 12 months.
- Invoice is required for claims. Free pickup and drop is available for in-warranty products.
- Out-of-warranty repairs are chargeable; an estimate is shared before work starts.
- Target resolution time: 3 working days after the product reaches the service center.
`;

function warrantyStatus(p) {
  const exp = new Date(p.purchaseDate);
  exp.setMonth(exp.getMonth() + p.warrantyMonths);
  const daysLeft = Math.ceil((exp.getTime() - Date.now()) / DAY);
  return {
    serial: p.serial,
    product: p.name,
    category: p.category,
    purchaseDate: p.purchaseDate,
    expiryDate: exp.toISOString().slice(0, 10),
    active: daysLeft > 0,
    daysLeft: Math.max(daysLeft, 0),
    daysExpired: daysLeft < 0 ? Math.abs(daysLeft) : 0
  };
}

function claimView(c) {
  // Demo simulation: claim advances one stage every minute so you can show live tracking.
  const stage = c.frozen ? c.baseStage : Math.min(STAGES.length - 1, c.baseStage + Math.floor((Date.now() - c.createdAt) / 60000));
  const p = products.find((x) => x.serial === c.serial);
  return {
    id: c.id,
    serial: c.serial,
    product: p ? p.name : 'Unknown',
    issue: c.issue,
    stage,
    stages: STAGES,
    status: STAGES[stage],
    createdAt: new Date(c.createdAt).toISOString(),
    slaDue: new Date(c.createdAt + 3 * DAY).toISOString()
  };
}

module.exports = { products, claims, centers, policy, STAGES, warrantyStatus, claimView };
