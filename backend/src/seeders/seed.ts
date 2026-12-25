import mongoose from 'mongoose';
import { connectDB } from '../config/db';
import { env } from '../config/env';
import { ROLE_PERMISSIONS } from '../common/permissions';
import { User, RoleModel, PermissionModel } from '../database/models/auth.models';
import { HospitalBranch, Department, Doctor, Patient, Receptionist } from '../database/models/org.models';
import { DoctorSchedule, Appointment, AppointmentStatusHistory, QueueToken } from '../database/models/clinical.models';
import { Invoice } from '../database/models/billing.models';
import { FAQ, KnowledgeBase, Notification, Feedback, SupportTicket, HospitalSettings, WebsiteContent } from '../database/models/support.models';

const BRANCHES = [
  { name: 'MedCare Central Campus', code: 'CENT', address: '450 Healthcare Blvd, Medical District', city: 'Metro City', phone: '+1-555-234-5678', email: 'central@medcarehospital.org' },
  { name: 'MedCare North Wing Center', code: 'NRTH', address: '1200 Northwood Ave, Uptown', city: 'Metro City', phone: '+1-555-234-6600', email: 'north@medcarehospital.org' },
  { name: 'MedCare Westside Clinic', code: 'WEST', address: '85 Westpark Drive, Westside', city: 'Metro City', phone: '+1-555-234-7700', email: 'west@medcarehospital.org' },
];

const DEPARTMENTS = [
  { name: 'General Medicine', code: 'GENMED', description: 'Primary care, preventive health, and chronic condition management.', location: 'Floor 1, Wing A', consultationFeeRange: '$50 - $80' },
  { name: 'Cardiology', code: 'CARDIO', description: 'Heart & vascular diagnostics, hypertension, and preventive cardiology.', location: 'Floor 2, Heart Center', consultationFeeRange: '$110 - $160' },
  { name: 'Dermatology', code: 'DERMA', description: 'Clinical skin, hair, and nail care and allergy evaluations.', location: 'Floor 2, Wing B', consultationFeeRange: '$75 - $115' },
  { name: 'Orthopedics', code: 'ORTHO', description: 'Joint, bone, sports injury, and musculoskeletal rehabilitation.', location: 'Floor 3, Ortho Wing', consultationFeeRange: '$95 - $145' },
  { name: 'Neurology', code: 'NEURO', description: 'Neurological evaluations including migraine and nerve care.', location: 'Floor 4, Neuro Block', consultationFeeRange: '$120 - $170' },
  { name: 'Pediatrics', code: 'PEDIA', description: 'Infant, child, and adolescent healthcare and immunizations.', location: 'Floor 1, Family Wing', consultationFeeRange: '$60 - $95' },
  { name: 'ENT (Otolaryngology)', code: 'ENT', description: 'Ear, nose, throat, and sinus outpatient consultations.', location: 'Floor 3, Wing A', consultationFeeRange: '$70 - $110' },
  { name: 'Ophthalmology', code: 'OPHTH', description: 'Comprehensive eye exams and vision care services.', location: 'Floor 2, Vision Suite', consultationFeeRange: '$80 - $125' },
  { name: 'Gynecology', code: 'GYNEC', description: 'Women’s health, prenatal guidance, and preventive screenings.', location: 'Floor 3, Women’s Wing', consultationFeeRange: '$90 - $140' },
  { name: 'Pulmonology', code: 'PULMO', description: 'Respiratory health, asthma management, and lung function testing.', location: 'Floor 4, Wing B', consultationFeeRange: '$100 - $150' },
];

const FIRST_NAMES = ['Sarah', 'Marcus', 'Priya', 'David', 'Elena', 'James', 'Ananya', 'Robert', 'Sophia', 'Daniel', 'Olivia', 'Liam', 'Maya', 'Lucas', 'Chloe'];
const LAST_NAMES = ['Chen', 'Vance', 'Nair', 'Miller', 'Rostova', 'Okafor', 'Sharma', 'Kim', 'Patel', 'Brooks', 'Garcia', 'Bennett', 'Nguyen', 'Wright', 'Foster'];

const addDays = (base: Date, days: number) => {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

async function seed() {
  if (env.nodeEnv === 'production') {
    console.error('Refusing to seed production environment.');
    process.exit(1);
  }

  await connectDB();
  const existing = await User.countDocuments();
  if (existing > 0 && !process.argv.includes('--force')) {
    console.log('Database already seeded. Run with --force to reset.');
    process.exit(0);
  }

  if (process.argv.includes('--force')) {
    await Promise.all([
      User.deleteMany({}), RoleModel.deleteMany({}), PermissionModel.deleteMany({}),
      HospitalBranch.deleteMany({}), Department.deleteMany({}), Doctor.deleteMany({}),
      Patient.deleteMany({}), Receptionist.deleteMany({}), DoctorSchedule.deleteMany({}),
      Appointment.deleteMany({}), AppointmentStatusHistory.deleteMany({}), QueueToken.deleteMany({}),
      Invoice.deleteMany({}), FAQ.deleteMany({}), KnowledgeBase.deleteMany({}),
      Notification.deleteMany({}), Feedback.deleteMany({}), SupportTicket.deleteMany({}),
      HospitalSettings.deleteMany({}), WebsiteContent.deleteMany({}),
    ]);
  }

  // Roles & Permissions
  const allPermKeys = Array.from(new Set(Object.values(ROLE_PERMISSIONS).flat()));
  await PermissionModel.insertMany(allPermKeys.map((key) => ({ key, module: key.split(':')[0], description: `Allows ${key}` })));
  await RoleModel.insertMany(
    Object.entries(ROLE_PERMISSIONS).map(([name, permissions]) => ({ name, permissions, description: `Enterprise ${name} role` }))
  );

  // 1. 3 Branches
  const branches = await HospitalBranch.insertMany(BRANCHES);

  // 2. 10 Departments
  const departments = await Department.insertMany(
    DEPARTMENTS.map((d) => ({ ...d, branches: branches.map((b) => b._id) }))
  );

  // 3. 1 Super Admin
  await User.create({
    name: 'Victoria Sterling (Super Admin)',
    email: 'superadmin@medcarehospital.org',
    password: 'SuperAdmin@123',
    role: 'super_admin',
    permissions: ROLE_PERMISSIONS.super_admin,
    phone: '+1-555-0100',
  });

  // 4. 3 Hospital Admins (1 per branch)
  const adminEmails = ['admin.central@medcarehospital.org', 'admin.north@medcarehospital.org', 'admin.west@medcarehospital.org'];
  for (let i = 0; i < 3; i++) {
    await User.create({
      name: `${BRANCHES[i].code} Hospital Admin`,
      email: adminEmails[i],
      password: 'Admin@123',
      role: 'hospital_admin',
      permissions: ROLE_PERMISSIONS.hospital_admin,
      assignedBranch: branches[i]._id,
      phone: `+1-555-010${i + 1}`,
    });
  }

  // 5. 6 Receptionists (2 per branch)
  for (let i = 0; i < 6; i++) {
    const branch = branches[i % 3];
    const email = i === 0 ? 'reception.central@medcarehospital.org' : `reception.${i + 1}@medcarehospital.org`;
    const u = await User.create({
      name: `Receptionist ${FIRST_NAMES[i]} ${LAST_NAMES[i]}`,
      email,
      password: 'Reception@123',
      role: 'receptionist',
      permissions: ROLE_PERMISSIONS.receptionist,
      assignedBranch: branch._id,
      phone: `+1-555-040${i}`,
    });
    await Receptionist.create({ user: u._id, branch: branch._id, deskNumber: `Desk ${(i % 2) + 1}` });
  }

  // 6. 30 Doctors + Weekly Schedules
  const doctors: any[] = [];
  for (let i = 0; i < 30; i++) {
    const first = FIRST_NAMES[i % FIRST_NAMES.length];
    const last = LAST_NAMES[(i + Math.floor(i / FIRST_NAMES.length)) % LAST_NAMES.length];
    const fullName = `${first} ${last}`;
    const email = i === 0 ? 'dr.sarah.chen@medcarehospital.org' : `dr.${first.toLowerCase()}.${last.toLowerCase()}.${i}@medcarehospital.org`;
    const branch = branches[i % branches.length];
    const dept = departments[i % departments.length];

    const u = await User.create({
      name: fullName,
      email,
      password: 'Doctor@123',
      role: 'doctor',
      permissions: ROLE_PERMISSIONS.doctor,
      assignedBranch: branch._id,
      phone: `+1-555-02${String(i + 10).padStart(2, '0')}`,
    });

    const doc = await Doctor.create({
      user: u._id,
      branch: branch._id,
      department: dept._id,
      specialization: `${dept.name} Specialist`,
      qualification: i % 2 === 0 ? 'MD, Board Certified' : 'MBBS, MS',
      experienceYears: 5 + (i % 15),
      consultationFee: 60 + (i % 8) * 15,
      roomNumber: `Room ${101 + (i % 20)}`,
      bio: `Dr. ${fullName} practices ${dept.name} at ${branch.name} with ${5 + (i % 15)} years of clinical experience.`,
    });

    await DoctorSchedule.insertMany(
      [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
        doctor: doc._id,
        branch: branch._id,
        dayOfWeek,
        startTime: '09:00',
        endTime: dayOfWeek === 6 ? '13:00' : '17:00',
        breakStart: '13:00',
        breakEnd: '14:00',
        slotDurationMinutes: 30,
      }))
    );
    doctors.push({ doc, user: u });
  }

  // 7. 100 Patients
  const patients: any[] = [];
  const bloodGroups = ['A+', 'B+', 'O+', 'AB+', 'A-', 'O-'] as const;
  for (let i = 0; i < 100; i++) {
    const first = FIRST_NAMES[(i + 3) % FIRST_NAMES.length];
    const last = LAST_NAMES[(i + 5) % LAST_NAMES.length];
    const fullName = i === 0 ? 'John Doe' : `${first} ${last} ${i}`;
    const email = i === 0 ? 'john.doe@example.com' : `patient.${i + 1}@example.com`;
    const u = await User.create({
      name: fullName,
      email,
      password: 'Patient@123',
      role: 'patient',
      permissions: ROLE_PERMISSIONS.patient,
      phone: `+1-555-03${String(i).padStart(2, '0')}`,
    });
    const p = await Patient.create({
      user: u._id,
      primaryBranch: branches[i % 3]._id,
      gender: i % 2 === 0 ? 'Male' : 'Female',
      bloodGroup: bloodGroups[i % bloodGroups.length],
      address: `${100 + i} Maple Street, Metro City`,
    });
    patients.push({ pat: p, user: u });
  }

  // 8. 300 Appointments (guaranteed unique doctor + date + timeSlot)
  const today = new Date();
  const slots = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '14:00', '14:30', '15:00', '15:30'];
  const statuses = ['Pending', 'Confirmed', 'Waiting', 'Completed', 'Cancelled'] as const;
  const createdApts: any[] = [];

  for (let i = 0; i < 300; i++) {
    const docEntry = doctors[i % doctors.length];
    const patEntry = patients[i % patients.length];
    const round = Math.floor(i / doctors.length);
    const dayOffset = (round % 12) + 1;
    let aptDate = addDays(today, dayOffset);
    if (new Date(aptDate + 'T00:00:00Z').getUTCDay() === 0) {
      aptDate = addDays(today, dayOffset + 1);
    }
    const timeSlot = slots[Math.floor(round / 12) % slots.length];
    const status = statuses[i % statuses.length];

    const apt = await Appointment.create({
      branch: docEntry.doc.branch,
      patient: patEntry.pat._id,
      doctor: docEntry.doc._id,
      department: docEntry.doc.department,
      appointmentDate: aptDate,
      timeSlot,
      status,
      reasonForVisit: `Scheduled outpatient consultation #${i + 1}`,
      cancellationReason: status === 'Cancelled' ? 'Patient requested cancellation' : '',
    });
    createdApts.push({ apt, docEntry, patEntry });
  }

  // Sample Queue Tokens for today & Invoices for Completed appointments
  const todayStr = today.toISOString().slice(0, 10);
  const completedApts = createdApts.filter((x) => x.apt.status === 'Completed').slice(0, 20);
  for (let i = 0; i < completedApts.length; i++) {
    const { apt, docEntry, patEntry } = completedApts[i];
    await Invoice.create({
      branch: apt.branch,
      appointment: apt._id,
      patient: patEntry.pat._id,
      consultationFee: docEntry.doc.consultationFee,
      serviceCharges: 10,
      totalAmount: docEntry.doc.consultationFee + 10,
      status: i % 2 === 0 ? 'Paid' : 'Issued',
      paymentStatus: i % 2 === 0 ? 'Paid' : 'Pending',
      isSimulated: true,
    });
  }

  const waitingApts = createdApts.filter((x) => x.apt.status === 'Waiting').slice(0, 10);
  for (let i = 0; i < waitingApts.length; i++) {
    const { apt, docEntry, patEntry } = waitingApts[i];
    await QueueToken.create({
      tokenNumber: `T-${String(i + 1).padStart(3, '0')}`,
      queueDate: todayStr,
      branch: apt.branch,
      doctor: docEntry.doc._id,
      appointment: apt._id,
      patient: patEntry.pat._id,
      status: 'Waiting',
      estimatedWaitMinutes: (i + 1) * 10,
    });
  }

  // 9. FAQs, KnowledgeBase, Notifications, Feedback, Tickets, Settings
  await FAQ.insertMany([
    { question: 'What are MedCare Hospital OPD working hours?', answer: 'OPD is open Monday–Saturday 8:00 AM – 8:00 PM and Sunday 9:00 AM – 2:00 PM. Emergency operates 24/7.', category: 'Hours', displayOrder: 1 },
    { question: 'How do I book an appointment?', answer: 'Log in to your Patient Portal, choose a branch and doctor, pick an available date and slot, and confirm.', category: 'Appointments', displayOrder: 2 },
    { question: 'How does check-in and queue token generation work?', answer: 'When you arrive at reception, the receptionist checks you in and issues a live queue token visible in your portal.', category: 'Queue', displayOrder: 3 },
    { question: 'Does the AI Assistant diagnose medical conditions?', answer: 'No. It provides hospital administrative assistance only. Consult a doctor for medical advice.', category: 'AI Assistant', displayOrder: 4 },
  ]);

  await KnowledgeBase.insertMany([
    { title: 'Hospital Parking & Gate Access', content: 'Visitor parking is available at Gate 2 of MedCare Central Campus and Basement Level 1 at North Wing.', category: 'Facilities', sourceRef: 'MedCare Visitor Guide' },
    { title: 'Insurance & Billing Policy', content: 'MedCare accepts major health insurance providers. Invoices are generated upon consultation completion.', category: 'Billing', sourceRef: 'MedCare Billing Policy' },
    { title: 'Walk-In & Emergency Triage', content: 'Walk-in patients can register at the Reception Desk for same-day slots. Emergencies are handled 24/7.', category: 'Operations', sourceRef: 'MedCare Front Desk SOP' },
  ]);

  await Notification.insertMany(
    createdApts.slice(0, 15).map((item) => ({
      user: item.patEntry.user._id,
      title: `Appointment ${item.apt.status}`,
      message: `Your appointment ${item.apt.appointmentRefId} on ${item.apt.appointmentDate} at ${item.apt.timeSlot} is ${item.apt.status}.`,
      type: 'appointment',
    }))
  );

  await Feedback.create({
    patient: patients[0].pat._id,
    branch: branches[0]._id,
    rating: 5,
    comment: 'Smooth online booking and helpful reception check-in.',
    status: 'Approved',
  });

  await SupportTicket.create({
    user: patients[0].user._id,
    branch: branches[0]._id,
    subject: 'Question about insurance card verification',
    category: 'Billing',
    priority: 'Low',
    status: 'Open',
  });

  await HospitalSettings.create({});
  await WebsiteContent.insertMany([
    { key: 'privacy_policy', title: 'Privacy Policy', body: 'MedCare General Hospital protects patient personal data using role-based access control and data minimization.' },
    { key: 'terms_conditions', title: 'Terms and Conditions', body: 'Online appointment slots are subject to doctor availability. AI Assistant provides administrative guidance only.' },
  ]);

  console.log('=== Enterprise Database Seeded Successfully ===');
  console.log('Super Admin  : superadmin@medcarehospital.org / SuperAdmin@123');
  console.log('Branch Admin : admin.central@medcarehospital.org / Admin@123');
  console.log('Receptionist : reception.central@medcarehospital.org / Reception@123');
  console.log('Doctor       : dr.sarah.chen@medcarehospital.org / Doctor@123');
  console.log('Patient      : john.doe@example.com / Patient@123');

  await mongoose.connection.close();
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed error:', err);
  process.exit(1);
});
