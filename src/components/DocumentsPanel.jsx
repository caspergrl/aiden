import { useState, useRef, useEffect } from 'react';
import { FileText, Image, Trash2, Download, Upload, AlertCircle, Plus } from 'lucide-react';
import {
  ref as storageRef, listAll, getMetadata,
  getDownloadURL, uploadBytes, deleteObject,
} from 'firebase/storage';
import { storage } from '../firebase';
import { useAuth } from '../App';
import { pendo } from '../pendo';
import EmptyState from './EmptyState';
import { C, card } from '../theme';

// ─── Documents library ─────────────────────────────────────────────────────────
// All of the user's uploaded documents, stored under users/{uid}/documents
// (the same place each care recipient's Documents tab reads from, so a file
// tagged to someone shows up in both places).

const AVATAR_COLORS = [C.rose, C.primary, C.sage, C.lavender, C.peach];
function rColor(id) {
  if (!id) return C.primary;
  const n = String(id).split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  return AVATAR_COLORS[Math.abs(n) % AVATAR_COLORS.length];
}
function initials(name = '') { return name.split(' ').map(n => n[0]).join('').slice(0, 2); }

function fileTypeMeta(name = '', contentType = '') {
  const ext = name.split('.').pop().toLowerCase();
  if (ext === 'pdf' || contentType === 'application/pdf') return { label: 'PDF', color: '#e05050', icon: 'file' };
  if (['jpg', 'jpeg'].includes(ext) || contentType.startsWith('image/jpeg')) return { label: 'JPG', color: C.primary, icon: 'image' };
  if (ext === 'png' || contentType === 'image/png') return { label: 'PNG', color: C.lavender, icon: 'image' };
  if (['doc', 'docx'].includes(ext)) return { label: 'DOC', color: C.primaryDark, icon: 'file' };
  return { label: 'File', color: C.mutedLight, icon: 'file' };
}
function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
function fmtSize(bytes) {
  const b = parseInt(bytes);
  if (!b) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

export default function DocumentsPanel({ recipients = [] }) {
  const { user } = useAuth();
  const [docs, setDocs]               = useState([]);
  const [loading, setLoading]         = useState(true);
  const [uploading, setUploading]     = useState(false);
  const [deletingDoc, setDeletingDoc] = useState(null);
  const [error, setError]             = useState('');
  const [uploadRecipId, setUploadRecipId] = useState('');
  const [filterId, setFilterId]       = useState(null);
  const fileInput = useRef(null);

  useEffect(() => { if (user) loadDocs(); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadDocs() {
    setLoading(true); setError('');
    try {
      const result = await listAll(storageRef(storage, `users/${user.uid}/documents`));
      const items = await Promise.all(result.items.map(async itemRef => {
        const [meta, url] = await Promise.all([getMetadata(itemRef), getDownloadURL(itemRef)]);
        return {
          fullPath:    itemRef.fullPath,
          ref:         itemRef,
          name:        meta.customMetadata?.originalName ?? itemRef.name,
          docType:     meta.customMetadata?.docType || '',
          size:        meta.size,
          uploadedAt:  meta.timeCreated,
          contentType: meta.contentType,
          recipientId: meta.customMetadata?.recipientId || null,
          url,
        };
      }));
      items.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
      setDocs(items);
    } catch {
      setError('Could not load documents. Please try again.');
    }
    setLoading(false);
  }

  async function handleUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    setUploading(true); setError('');
    try {
      const customMetadata = { originalName: file.name };
      if (uploadRecipId) customMetadata.recipientId = String(uploadRecipId);
      await uploadBytes(storageRef(storage, `users/${user.uid}/documents/${Date.now()}_${file.name}`), file, { customMetadata });
      // Never send file names
      pendo.track('document_uploaded', {
        file_type: fileTypeMeta(file.name, file.type).label,
        file_size_bytes: file.size,
        has_recipient_tag: !!uploadRecipId,
        total_documents: docs.length + 1,
      });
      await loadDocs();
    } catch {
      setError('Upload failed — please try again.');
    }
    setUploading(false);
  }

  async function handleDelete(d) {
    setError('');
    try {
      await deleteObject(d.ref);
      setDocs(prev => prev.filter(x => x.fullPath !== d.fullPath));
      setDeletingDoc(null);
    } catch {
      setError('Could not delete document.');
    }
  }

  function handleDownload(d) {
    const a = document.createElement('a');
    a.href = d.url; a.download = d.name; a.target = '_blank'; a.rel = 'noopener noreferrer';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  }

  const filtered = filterId ? docs.filter(d => String(d.recipientId) === String(filterId)) : docs;

  return (
    <div>
      <input ref={fileInput} type="file" accept=".png,.jpg,.jpeg,.pdf,.doc,.docx" style={{ display: 'none' }} onChange={handleUpload} />

      {/* Header row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
        <p style={{ fontSize: 14, color: C.muted }}>Store insurance cards, medical records and legal documents.</p>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
          {recipients.length > 0 && (
            <select value={uploadRecipId} onChange={e => setUploadRecipId(e.target.value)}
              style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 10px', fontSize: 12, color: uploadRecipId ? C.text : C.muted, background: '#fff', cursor: 'pointer' }}>
              <option value="">Tag a person (optional)</option>
              {recipients.map(r => <option key={r.id} value={r.id}>{r.nickname || r.name.split(' ')[0]}</option>)}
            </select>
          )}
          <button onClick={() => fileInput.current?.click()} disabled={uploading}
            style={{ display: 'flex', alignItems: 'center', gap: 7, background: uploading ? C.border : C.roseDark, color: '#fff', border: 'none', borderRadius: 10, padding: '9px 18px', fontSize: 13, fontWeight: 700, cursor: uploading ? 'default' : 'pointer' }}>
            <Upload size={14} /> {uploading ? 'Uploading…' : 'Upload'}
          </button>
        </div>
      </div>

      {/* Filter */}
      {recipients.length > 0 && docs.length > 0 && (
        <div style={{ display: 'flex', gap: 6, marginBottom: 16, flexWrap: 'wrap' }}>
          {[{ id: null, label: 'All' }, ...recipients.map(r => ({ id: r.id, label: r.nickname || r.name.split(' ')[0] }))].map(opt => {
            const active = String(filterId) === String(opt.id);
            const col = opt.id ? rColor(opt.id) : C.roseDark;
            return (
              <button key={String(opt.id)} onClick={() => setFilterId(opt.id)}
                style={{ padding: '5px 12px', borderRadius: 20, border: `1.5px solid ${active ? col : C.border}`, background: active ? col + '15' : 'transparent', color: active ? col : C.muted, fontSize: 12, fontWeight: active ? 700 : 500, cursor: 'pointer' }}>
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <div style={{ background: '#fdf5f5', border: `1px solid ${C.coral}30`, borderRadius: 12, padding: '12px 16px', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
          <AlertCircle size={15} color={C.coral} style={{ flexShrink: 0 }} />
          <p style={{ fontSize: 13, color: C.coral }}>{error}</p>
        </div>
      )}

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
          <div style={{ width: 28, height: 28, border: `3px solid ${C.border}`, borderTopColor: C.roseDark, borderRadius: '50%', animation: 'aidenSpin 0.7s linear infinite' }} />
          <style>{`@keyframes aidenSpin { to { transform: rotate(360deg); } }`}</style>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {filtered.length === 0 && !error && (filterId ? (
            <p style={{ fontSize: 14, color: C.mutedLight, textAlign: 'center', padding: '24px 0' }}>No documents for this person.</p>
          ) : (
            <div style={card}>
              <EmptyState icon={FileText} title="Keep important papers in one place"
                body="Upload wills, directives, insurance cards and medical records so you can find them fast. PDF, image or Word doc."
                actionLabel="Upload a document" actionIcon={Upload} onAction={() => fileInput.current?.click()} />
            </div>
          ))}

          {filtered.map(d => {
            const meta  = fileTypeMeta(d.name, d.contentType);
            const recip = d.recipientId ? recipients.find(r => String(r.id) === String(d.recipientId)) : null;
            return (
              <div key={d.fullPath} style={card}>
                {deletingDoc === d.fullPath ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <Trash2 size={15} color={C.coral} style={{ flexShrink: 0 }} />
                    <span style={{ fontSize: 13, fontWeight: 600, color: C.text, flex: 1 }}>Delete <strong>{d.name}</strong>? This cannot be undone.</span>
                    <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                      <button onClick={() => handleDelete(d)} style={{ background: C.coral, color: '#fff', border: 'none', borderRadius: 8, padding: '6px 14px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Delete</button>
                      <button onClick={() => setDeletingDoc(null)} style={{ background: C.bgWarm, color: C.muted, border: 'none', borderRadius: 8, padding: '6px 14px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={{ width: 44, height: 44, background: meta.color + '18', borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {meta.icon === 'image' ? <Image size={20} color={meta.color} /> : <FileText size={20} color={meta.color} />}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 13, fontWeight: 700, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</p>
                      <p style={{ fontSize: 12, color: C.mutedLight, marginTop: 2 }}>
                        {d.docType ? `${d.docType} · ` : ''}{meta.label}{d.size ? ` · ${fmtSize(d.size)}` : ''} · Uploaded {fmtDate(d.uploadedAt)}
                      </p>
                    </div>
                    {recip && (
                      <div title={recip.nickname || recip.name} style={{ width: 28, height: 28, borderRadius: '50%', background: rColor(recip.id) + '22', border: `1.5px solid ${rColor(recip.id)}55`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: rColor(recip.id), flexShrink: 0 }}>
                        {initials(recip.name)}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                      <button onClick={() => handleDownload(d)} title="Download"
                        style={{ width: 36, height: 36, background: C.primary + '18', border: 'none', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                        <Download size={15} color={C.primaryDark} />
                      </button>
                      <button onClick={() => setDeletingDoc(d.fullPath)} title="Delete"
                        style={{ width: 36, height: 36, background: 'none', border: 'none', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: C.muted }}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {filtered.length > 0 && (
            <button onClick={() => fileInput.current?.click()} disabled={uploading}
              style={{ width: '100%', border: `1px solid ${C.rose}30`, borderRadius: 12, padding: '10px 18px', background: C.roseLight, color: C.roseDark, fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Plus size={14} /> Upload another document
            </button>
          )}
        </div>
      )}
    </div>
  );
}
