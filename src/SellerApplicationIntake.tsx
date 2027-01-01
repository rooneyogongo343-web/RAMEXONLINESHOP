import { useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ClipboardList, RefreshCw } from 'lucide-react';

type Application = {
  id: string;
  application_number: string;
  legal_name: string;
  business_name: string;
  phone: string;
  email: string;
  county: string;
  physical_shop_address: string;
  product_categories: string[];
  business_description: string | null;
  seller_experience: string | null;
  fulfilment_plan: string | null;
  preparation_time: string | null;
  status: string;
  review_notes: string | null;
  created_at: string;
};

type Props = { db: SupabaseClient | null };

const blank = {
  seller_type: 'business',
  legal_name: '',
  business_name: '',
  phone: '',
  email: '',
  county: 'Laikipia',
  physical_shop_address: '',
  product_categories: '',
  business_description: '',
  seller_experience: '',
  fulfilment_plan: '',
  preparation_time: ''
};

const statuses = [
  ['pending_review', 'Pending review'],
  ['documents_required', 'Documents required'],
  ['under_verification', 'Under verification'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
  ['suspended', 'Suspended']
];

export default function SellerApplicationIntake({ db }: Props) {
  const [form, setForm] = useState(blank);
  const [rows, setRows] = useState<Application[]>([]);
  const [edits, setEdits] = useState<Record<string, { status: string; notes: string }>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const load = async () => {
    if (!db) return;
    const { data, error } = await db.from('seller_applications')
      .select('id,application_number,legal_name,business_name,phone,email,county,physical_shop_address,product_categories,business_description,seller_experience,fulfilment_plan,preparation_time,status,review_notes,created_at')
      .eq('application_source', 'physical')
      .order('created_at', { ascending: false });
    if (error) setNotice('Physical applications could not be loaded: ' + error.message);
    else {
      const applications = (data || []) as Application[];
      setRows(applications);
      setEdits(current => {
        const next = { ...current };
        applications.forEach(a => {
          if (!next[a.id]) next[a.id] = { status: a.status, notes: a.review_notes || '' };
        });
        return next;
      });
    }
  };

  useEffect(() => { void load(); }, [db]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!db) return;
    setBusy(true);
    const payload = {
      application_source: 'physical',
      applicant_user_id: null,
      seller_type: form.seller_type,
      legal_name: form.legal_name.trim(),
      business_name: form.business_name.trim(),
      phone: form.phone.trim(),
      email: form.email.trim().toLowerCase(),
      county: form.county.trim(),
      physical_shop_address: form.physical_shop_address.trim(),
      product_categories: form.product_categories.split(',').map(x => x.trim()).filter(Boolean),
      business_description: form.business_description.trim() || null,
      seller_experience: form.seller_experience.trim() || null,
      fulfilment_plan: form.fulfilment_plan.trim() || null,
      preparation_time: form.preparation_time.trim() || null,
      status: 'pending_review'
    };
    const { data, error } = await db.from('seller_applications').insert(payload)
      .select('application_number').single();
    if (error) setNotice('Could not record the paper application: ' + error.message);
    else {
      setForm(blank);
      setNotice('Physical application recorded. Reference: ' + data.application_number);
      await load();
    }
    setBusy(false);
  };

  const saveReview = async (application: Application) => {
    if (!db) return;
    const edit = edits[application.id] || { status: application.status, notes: application.review_notes || '' };
    const { data: authData } = await db.auth.getUser();
    setBusy(true);
    const { error } = await db.from('seller_applications').update({
      status: edit.status,
      review_notes: edit.notes.trim() || null,
      reviewed_by: authData.user?.id || null,
      reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }).eq('id', application.id).select('id').maybeSingle();
    if (error) setNotice('Review update failed: ' + error.message);
    else {
      setNotice('Application ' + application.application_number + ' updated.');
      await load();
    }
    setBusy(false);
  };

  return <section className="admin-section">
    <div className="seller-products-head">
      <h3><ClipboardList size={17} style={{ verticalAlign: 'middle', marginRight: 7 }}/> Physical seller applications</h3>
      <button className="text-link" type="button" onClick={() => void load()}><RefreshCw size={14}/> Refresh</button>
    </div>
    <p>Record paper forms collected during in-person seller recruitment. The system assigns a unique reference and keeps the same review trail. Keep original paper forms and identity documents securely; do not upload or store identity-document numbers in this intake form.</p>
    <form className="stack-form" onSubmit={submit}>
      <h4>Record a paper application</h4>
      <div className="form-pair">
        <label>Seller type<select value={form.seller_type} onChange={e => setForm({ ...form, seller_type: e.target.value })}><option value="business">Registered / trading business</option><option value="individual">Individual seller</option></select></label>
        <label>Applicant's full legal name<input required value={form.legal_name} onChange={e => setForm({ ...form, legal_name: e.target.value })}/></label>
      </div>
      <label>Business / shop name<input required value={form.business_name} onChange={e => setForm({ ...form, business_name: e.target.value })}/></label>
      <div className="form-pair">
        <label>Phone number<input required value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })}/></label>
        <label>Email address<input type="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })}/></label>
      </div>
      <div className="form-pair">
        <label>County<input required value={form.county} onChange={e => setForm({ ...form, county: e.target.value })}/></label>
        <label>Physical shop / business address<input required value={form.physical_shop_address} onChange={e => setForm({ ...form, physical_shop_address: e.target.value })}/></label>
      </div>
      <label>Product categories (separate with commas)<input value={form.product_categories} onChange={e => setForm({ ...form, product_categories: e.target.value })} placeholder="Men's fashion, shoes, bags"/></label>
      <label>Business / product description<textarea rows={2} value={form.business_description} onChange={e => setForm({ ...form, business_description: e.target.value })}/></label>
      <div className="form-pair">
        <label>Seller experience<textarea rows={2} value={form.seller_experience} onChange={e => setForm({ ...form, seller_experience: e.target.value })}/></label>
        <label>Order fulfilment plan<textarea rows={2} value={form.fulfilment_plan} onChange={e => setForm({ ...form, fulfilment_plan: e.target.value })}/></label>
      </div>
      <label>Expected preparation time<input value={form.preparation_time} onChange={e => setForm({ ...form, preparation_time: e.target.value })} placeholder="e.g. 1–2 working days"/></label>
      <button className="primary-btn" disabled={busy}>{busy ? 'Saving…' : 'Record physical application'}</button>
    </form>
    <h4>Physical application review queue · {rows.length}</h4>
    {rows.map(application => {
      const edit = edits[application.id] || { status: application.status, notes: application.review_notes || '' };
      return <article className="admin-row" key={application.id} style={{ alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <b>{application.application_number} · {application.business_name}</b>
          <small>{application.legal_name} · {application.phone} · {application.email}</small>
          <small>{application.physical_shop_address} · {application.county}</small>
          <small>Categories: {(application.product_categories || []).join(', ') || 'Not specified'} · Received {new Date(application.created_at).toLocaleDateString('en-KE')}</small>
          <label style={{ display: 'grid', gap: 5, marginTop: 8 }}>Review notes<textarea rows={2} value={edit.notes} onChange={e => setEdits(current => ({ ...current, [application.id]: { ...edit, notes: e.target.value } }))} placeholder="Record missing documents, verification outcome or reason for decision"/></label>
        </div>
        <div className="admin-row-actions" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <select aria-label={'Status for ' + application.application_number} value={edit.status} onChange={e => setEdits(current => ({ ...current, [application.id]: { ...edit, status: e.target.value } }))}>
            {statuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <button type="button" disabled={busy} onClick={() => void saveReview(application)}>Save review</button>
        </div>
      </article>;
    })}
    {!rows.length && <p>No physical seller applications have been recorded yet.</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
