import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Building2, CalendarCheck, Stethoscope, Bot, MapPin, Phone, Mail, Clock,
  ArrowRight, Search, ShieldCheck, Ambulance, FlaskConical, Pill, Scan, HelpCircle, Award,
} from 'lucide-react';
import api from '../../services/api';
import { SkeletonLoader, EmptyState } from '../../components/UI';
import ChatWidget from '../../components/ChatWidget';
import ScrollReveal from '../../components/ScrollReveal';

export function HomePage() {
  const { data: branches = [] } = useQuery({
    queryKey: ['public-branches'],
    queryFn: async () => (await api.get('/branches')).data.data || [],
  });
  const { data: departments = [] } = useQuery({
    queryKey: ['public-departments'],
    queryFn: async () => (await api.get('/departments')).data.data || [],
  });

  return (
    <div>
      <section className="mc-hero-mesh text-white py-20 px-4">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <div>
            <span className="inline-block px-3.5 py-1.5 rounded-full bg-[#0F766E]/35 backdrop-blur-md border border-teal-400/40 text-teal-100 text-xs font-semibold uppercase tracking-wide mb-4 shadow-xs">
              Enterprise Healthcare Operations Platform
            </span>
            <h1 className="text-4xl sm:text-5xl font-bold leading-tight">
              Coordinated Multi-Branch Care & Intelligent Patient Assistance
            </h1>
            <p className="mt-4 text-base text-slate-300 max-w-xl leading-relaxed">
              Discover specialists across our hospital branches, book conflict-free consultation slots, track live queue tokens, and get 24/7 administrative guidance.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link to="/doctors" className="px-6 py-3 rounded-xl bg-[#0F766E] hover:bg-[#115E59] border border-teal-300/30 text-white font-semibold text-sm flex items-center gap-2">
                Find a Doctor <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/ai-assistant" className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/18 backdrop-blur-md border border-white/20 text-white font-semibold text-sm flex items-center gap-2 shadow-sm">
                <Bot className="w-4 h-4 text-[#0284C7]" /> AI Patient Assistant
              </Link>
            </div>
          </div>

          <div className="mc-stagger mc-glass-dark rounded-2xl p-6 grid grid-cols-2 gap-4">
            <div className="mc-card-enter mc-glass-dark-tile rounded-xl p-4">
              <p className="text-2xl font-bold text-white">{branches.length || 3}</p>
              <p className="text-xs text-slate-300 mt-1">Hospital Branches</p>
            </div>
            <div className="mc-card-enter mc-glass-dark-tile rounded-xl p-4">
              <p className="text-2xl font-bold text-white">{departments.length || 10}</p>
              <p className="text-xs text-slate-300 mt-1">Clinical Departments</p>
            </div>
            <div className="mc-card-enter mc-glass-dark-tile rounded-xl p-4">
              <p className="text-2xl font-bold text-sky-300">Live Queue</p>
              <p className="text-xs text-slate-300 mt-1">Real-Time Token Tracking</p>
            </div>
            <div className="mc-card-enter mc-glass-dark-tile rounded-xl p-4">
              <p className="text-2xl font-bold text-teal-300">24/7 AI</p>
              <p className="text-xs text-slate-300 mt-1">Administrative Helpdesk</p>
            </div>
          </div>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <ScrollReveal>
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-slate-900">Our Hospital Branches</h2>
            <Link to="/branches" className="text-sm font-semibold text-[#0F766E] hover:underline">View All Branches</Link>
          </div>
        </ScrollReveal>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {branches.slice(0, 3).map((b: any, idx: number) => (
            <ScrollReveal key={b._id} delayMs={idx * 70}>
              <div className="mc-glass-panel mc-card-hover p-6 rounded-2xl border h-full">
                <span className="mc-glass-pill text-xs font-bold px-2.5 py-1 rounded-full bg-teal-50/80 border border-teal-200/70 text-[#0F766E]">{b.code}</span>
                <h3 className="mt-3 font-bold text-lg text-slate-900">{b.name}</h3>
                <p className="mt-1.5 text-sm text-slate-600">{b.address}, {b.city}</p>
                <p className="mt-2 text-xs text-slate-500">{b.operatingHours}</p>
              </div>
            </ScrollReveal>
          ))}
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-14">
        <ScrollReveal>
          <div className="mc-glass-cta mc-card-hover text-white rounded-2xl p-8 flex flex-col md:flex-row items-center justify-between gap-6">
            <div>
              <h3 className="text-xl font-bold">Ready to Schedule Your Consultation?</h3>
              <p className="text-teal-50/90 text-sm mt-1">Register as a patient or log in to book available slots across all branches.</p>
            </div>
            <Link to="/register" className="px-6 py-3 rounded-xl bg-white/95 text-[#0F766E] font-semibold text-sm hover:bg-white shadow-md shrink-0 transition-transform duration-200 hover:-translate-y-0.5">
              Create Patient Account
            </Link>
          </div>
        </ScrollReveal>
      </section>
    </div>
  );
}

export function BranchesPage() {
  const { data: branches = [], isLoading } = useQuery({
    queryKey: ['branches'],
    queryFn: async () => (await api.get('/branches')).data.data || [],
  });
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-3xl font-bold text-slate-900 mb-2">Hospital Branches</h1>
      <p className="text-slate-600 mb-8">Select a MedCare campus near you.</p>
      {isLoading ? <SkeletonLoader /> : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {branches.map((b: any) => (
            <div key={b._id} className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold px-2.5 py-1 rounded bg-teal-50 text-[#0F766E]">{b.code}</span>
                <Building2 className="w-5 h-5 text-slate-400" />
              </div>
              <h3 className="text-xl font-bold text-slate-900">{b.name}</h3>
              <p className="text-sm text-slate-600 flex items-start gap-2"><MapPin className="w-4 h-4 shrink-0 mt-0.5 text-[#0F766E]" /> {b.address}, {b.city}</p>
              <p className="text-sm text-slate-600 flex items-center gap-2"><Phone className="w-4 h-4 text-[#0F766E]" /> {b.phone}</p>
              <p className="text-xs text-slate-500 flex items-center gap-2"><Clock className="w-4 h-4 text-[#0F766E]" /> {b.operatingHours}</p>
              <Link to={`/doctors?branch=${b._id}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F766E] pt-2 hover:underline">
                Browse Branch Doctors <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function DepartmentsPage() {
  const { data: departments = [], isLoading } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => (await api.get('/departments')).data.data || [],
  });
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-3xl font-bold text-slate-900 mb-2">Clinical Departments</h1>
      <p className="text-slate-600 mb-8">Explore our multidisciplinary specialties.</p>
      {isLoading ? <SkeletonLoader /> : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {departments.map((d: any) => (
            <div key={d._id} className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col justify-between">
              <div>
                <span className="text-xs font-bold px-2.5 py-1 rounded bg-teal-50 text-[#0F766E]">{d.code}</span>
                <h3 className="mt-3 text-xl font-bold text-slate-900">{d.name}</h3>
                <p className="mt-2 text-sm text-slate-600">{d.description}</p>
                <p className="mt-3 text-xs text-slate-500">Location: {d.location} • Fees: {d.consultationFeeRange}</p>
              </div>
              <Link to={`/departments/${d._id}`} className="mt-5 text-sm font-semibold text-[#0F766E] hover:underline inline-flex items-center gap-1">
                Department Details <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function DepartmentDetailsPage() {
  const { id } = useParams();
  const { data: dept, isLoading } = useQuery({
    queryKey: ['department', id],
    queryFn: async () => (await api.get(`/departments/${id}`)).data.data,
  });
  if (isLoading) return <div className="max-w-4xl mx-auto p-8"><SkeletonLoader /></div>;
  if (!dept) return <div className="max-w-4xl mx-auto p-8"><EmptyState title="Department not found" /></div>;
  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <div className="bg-white rounded-xl border border-slate-200 p-8 space-y-4">
        <span className="text-xs font-bold px-2.5 py-1 rounded bg-teal-50 text-[#0F766E]">{dept.code}</span>
        <h1 className="text-3xl font-bold text-slate-900">{dept.name}</h1>
        <p className="text-slate-600">{dept.description}</p>
        <p className="text-sm text-slate-500">Location: {dept.location} | Fee Range: {dept.consultationFeeRange}</p>
        <Link to={`/doctors?department=${dept._id}`} className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F766E] text-white rounded-lg text-sm font-semibold">
          Find Doctors in {dept.name} <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}

export function FindDoctorsPage() {
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const [branch, setBranch] = useState(params.get('branch') || '');
  const [department, setDepartment] = useState(params.get('department') || '');

  const { data: branches = [] } = useQuery({ queryKey: ['branches'], queryFn: async () => (await api.get('/branches')).data.data || [] });
  const { data: departments = [] } = useQuery({ queryKey: ['departments'], queryFn: async () => (await api.get('/departments')).data.data || [] });
  const { data: doctors = [], isLoading } = useQuery({
    queryKey: ['doctors', search, branch, department],
    queryFn: async () => (await api.get('/doctors', { params: { search, branch, department } })).data.data || [],
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-3xl font-bold text-slate-900 mb-6">Find a Doctor</h1>
      <div className="bg-white p-4 rounded-xl border border-slate-200 mb-8 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search doctor or specialization..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <select value={branch} onChange={(e) => setBranch(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          <option value="">All Branches</option>
          {branches.map((b: any) => <option key={b._id} value={b._id}>{b.name}</option>)}
        </select>
        <select value={department} onChange={(e) => setDepartment(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          <option value="">All Departments</option>
          {departments.map((d: any) => <option key={d._id} value={d._id}>{d.name}</option>)}
        </select>
      </div>

      {isLoading ? <SkeletonLoader /> : doctors.length === 0 ? <EmptyState title="No doctors match your filters" /> : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {doctors.map((doc: any) => (
            <div key={doc._id} className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-lg text-slate-900">Dr. {doc.user?.name}</h3>
                    <p className="text-sm font-medium text-[#0F766E]">{doc.department?.name}</p>
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">${doc.consultationFee}</span>
                </div>
                <p className="mt-2 text-xs text-slate-600">{doc.specialization} • {doc.qualification}</p>
                <p className="mt-1 text-xs text-slate-500">{doc.branch?.name} • {doc.roomNumber}</p>
              </div>
              <div className="mt-5 flex gap-2">
                <Link to={`/doctors/${doc._id}`} className="flex-1 text-center py-2 text-sm border border-slate-300 rounded-lg hover:bg-slate-50">Profile</Link>
                <Link to={`/patient/book-appointment?doctorId=${doc._id}`} className="flex-1 text-center py-2 text-sm bg-[#0F766E] text-white rounded-lg hover:bg-[#115E59]">Book</Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function DoctorDetailsPage() {
  const { id } = useParams();
  const { data: doc, isLoading } = useQuery({
    queryKey: ['doctor', id],
    queryFn: async () => (await api.get(`/doctors/${id}`)).data.data,
  });
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  if (isLoading) return <div className="max-w-4xl mx-auto p-8"><SkeletonLoader /></div>;
  if (!doc) return <div className="max-w-4xl mx-auto p-8"><EmptyState title="Doctor not found" /></div>;

  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <div className="bg-white rounded-xl border border-slate-200 p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-6">
          <div>
            <span className="text-xs font-bold px-2.5 py-1 rounded bg-teal-50 text-[#0F766E]">{doc.department?.name}</span>
            <h1 className="mt-2 text-3xl font-bold text-slate-900">Dr. {doc.user?.name}</h1>
            <p className="text-slate-600">{doc.specialization} • {doc.qualification} • {doc.experienceYears} yrs exp</p>
            <p className="text-sm text-slate-500 mt-1">{doc.branch?.name} ({doc.roomNumber}) • Consultation Fee: <strong>${doc.consultationFee}</strong></p>
          </div>
          <Link to={`/patient/book-appointment?doctorId=${doc._id}`} className="px-5 py-2.5 rounded-lg bg-[#0F766E] text-white text-sm font-semibold">
            Book Appointment
          </Link>
        </div>
        {doc.bio && <p className="text-sm text-slate-600">{doc.bio}</p>}
        <div>
          <h2 className="font-semibold text-slate-900 mb-3">Weekly Schedule</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(doc.schedules || []).map((s: any) => (
              <div key={s._id} className="flex justify-between px-4 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-sm">
                <span className="font-medium">{DAYS[s.dayOfWeek]}</span>
                <span className="text-slate-600">{s.startTime} – {s.endTime}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AboutPage() {
  return (
    <div className="max-w-5xl mx-auto px-4 py-12 space-y-6">
      <h1 className="text-3xl font-bold text-slate-900">About MedCare General Hospital</h1>
      <p className="text-slate-600 leading-relaxed">
        MedCare General Hospital is a fictional enterprise healthcare network built to demonstrate coordinated multi-branch outpatient operations, queue token management, billing transparency, and administrative AI assistance.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4">
        {[
          { icon: Award, title: 'Quality Governance', desc: 'Role-based access control and audit-logged clinical operations.' },
          { icon: ShieldCheck, title: 'Data Privacy', desc: 'Strict separation of administrative AI from patient clinical records.' },
          { icon: Stethoscope, title: 'Multi-Branch Network', desc: 'Central Campus, North Wing Center, and Westside Clinic.' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="bg-white p-6 rounded-xl border border-slate-200">
              <Icon className="w-7 h-7 text-[#0F766E] mb-3" />
              <h3 className="font-semibold text-slate-900">{item.title}</h3>
              <p className="mt-1 text-sm text-slate-600">{item.desc}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ServicesFacilitiesPage({ mode }: { mode: 'services' | 'facilities' | 'resources' }) {
  const items =
    mode === 'facilities'
      ? [
          { icon: Scan, title: 'Radiology & MRI Suite', desc: 'Digital X-Ray, CT, Ultrasound, and MRI diagnostics.' },
          { icon: FlaskConical, title: 'Automated Pathology Lab', desc: 'Clinical chemistry, hematology, and preventive panels.' },
          { icon: Pill, title: '24/7 In-House Pharmacy', desc: 'Verified outpatient and inpatient medication dispensing.' },
        ]
      : mode === 'resources'
      ? [
          { icon: CalendarCheck, title: 'First-Visit Preparation Guide', desc: 'Bring photo ID, insurance card, and prior reports 15 minutes early.' },
          { icon: Clock, title: 'Queue & Check-In Guide', desc: 'Check in at reception to receive your live digital queue token.' },
          { icon: Bot, title: 'Using the AI Assistant', desc: 'Ask administrative questions anytime; consult doctors for medical advice.' },
        ]
      : [
          { icon: Stethoscope, title: 'Outpatient Consultations', desc: 'Scheduled visits across 10 clinical departments.' },
          { icon: Ambulance, title: '24/7 Emergency & Trauma', desc: 'Round-the-clock emergency stabilization and ambulance transport.' },
          { icon: ShieldCheck, title: 'Preventive Health Screenings', desc: 'Annual wellness and cardiac risk checkup packages.' },
        ];

  const title = mode === 'facilities' ? 'Hospital Facilities' : mode === 'resources' ? 'Health Information Resources' : 'Medical Services';
  return (
    <div className="max-w-6xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold text-slate-900 mb-8">{title}</h1>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {items.map((it) => {
          const Icon = it.icon;
          return (
            <div key={it.title} className="bg-white p-6 rounded-xl border border-slate-200">
              <Icon className="w-8 h-8 text-[#0F766E] mb-3" />
              <h3 className="font-semibold text-lg text-slate-900">{it.title}</h3>
              <p className="mt-2 text-sm text-slate-600">{it.desc}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AiAssistantPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold text-slate-900 mb-2">AI Patient Assistant</h1>
      <p className="text-sm text-slate-600 mb-6">Administrative assistance powered by Python FastAPI NLP & Semantic Retrieval.</p>
      <ChatWidget />
    </div>
  );
}

export function FaqPage() {
  const [branchId, setBranchId] = useState('');
  const { data: branches = [] } = useQuery({
    queryKey: ['branches'],
    queryFn: async () => (await api.get('/branches')).data.data || [],
  });
  const { data: faqs = [], isLoading } = useQuery({
    queryKey: ['faqs', branchId],
    queryFn: async () => (await api.get('/faqs', { params: branchId ? { branch: branchId } : {} })).data.data || [],
  });
  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <h1 className="text-3xl font-bold text-slate-900">Frequently Asked Questions</h1>
        <select
          aria-label="Filter FAQs by Branch"
          value={branchId}
          onChange={(e) => setBranchId(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-700"
        >
          <option value="">All Campuses (Global FAQs)</option>
          {branches.map((b: any) => (
            <option key={b._id} value={b._id}>{b.name}</option>
          ))}
        </select>
      </div>
      {isLoading ? <SkeletonLoader /> : faqs.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          No published FAQs found for the selected scope.
        </div>
      ) : (
        <div className="space-y-4">
          {faqs.map((f: any) => (
            <div key={f._id} className="bg-white rounded-xl border border-slate-200 p-6 flex gap-3">
              <HelpCircle className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[#0284C7] uppercase">{f.category}</span>
                  {f.branch?.name && (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-teal-50 text-[#0F766E] border border-teal-200">
                      {f.branch.name}
                    </span>
                  )}
                </div>
                <h3 className="font-semibold text-slate-900 mt-0.5">{f.question}</h3>
                <p className="mt-1.5 text-sm text-slate-600">{f.answer}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ContactPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold text-slate-900 mb-6">Contact Us</h1>
      <div className="bg-white rounded-xl border border-slate-200 p-8 space-y-4 text-sm text-slate-700">
        <p className="flex items-center gap-2"><MapPin className="w-4 h-4 text-[#0F766E]" /> 450 Healthcare Boulevard, Medical District, Metro City 560001</p>
        <p className="flex items-center gap-2"><Phone className="w-4 h-4 text-[#0F766E]" /> Front Desk: +1 (555) 234-5678 | Emergency: +1 (555) 911-0000</p>
        <p className="flex items-center gap-2"><Mail className="w-4 h-4 text-[#0F766E]" /> support@medcarehospital.org</p>
      </div>
    </div>
  );
}

export function LegalPage({ type }: { type: 'privacy' | 'terms' }) {
  const [content, setContent] = useState<any>(null);
  useEffect(() => {
    api.get('/content').then((r) => {
      const key = type === 'privacy' ? 'privacy_policy' : 'terms_conditions';
      setContent((r.data.data || []).find((c: any) => c.key === key));
    }).catch(() => {});
  }, [type]);
  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <div className="bg-white rounded-xl border border-slate-200 p-8">
        <h1 className="text-2xl font-bold text-slate-900">{content?.title || (type === 'privacy' ? 'Privacy Policy' : 'Terms & Conditions')}</h1>
        <p className="mt-4 text-sm text-slate-600 leading-relaxed">
          {content?.body || 'MedCare General Hospital enforces strict role-based access control, data minimization, and audit logging. All data in this development environment is fictional.'}
        </p>
      </div>
    </div>
  );
}
