import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { getAuthHeaders, handleAuthError } from './AdminAuthGuard';
import AdminLayout from './components/AdminLayout';

const FONT = "'Inter', -apple-system, 'Segoe UI', sans-serif";

const css = `
.em-page{background:transparent;font-family:${FONT};color:#1b2a28;padding-bottom:24px}
.em-wrap{max-width:100%;margin:0 auto;padding:0}
.em-bar{background:#fff;border:1px solid #dde4e2;border-radius:14px;margin:0 0 18px;padding:16px 20px;display:flex;flex-wrap:wrap;gap:14px 18px;align-items:center;justify-content:space-between;box-shadow:0 2px 6px rgba(15,42,71,.04)}
.em-bar-intro{min-width:220px;flex:1 1 240px}
.em-bar h2{margin:0 0 3px;font-size:18px;font-weight:700;letter-spacing:-.3px;color:#0f2a47}
.em-bar p{margin:0;font-size:13px;color:#5f716e;line-height:1.45}
.em-seg{display:inline-flex;background:#eef2f4;padding:4px;border-radius:10px;flex-shrink:0;gap:4px}
.em-seg button{border:0;background:transparent;padding:8px 14px;border-radius:7px;font:600 13px ${FONT};color:#52636a;cursor:pointer;transition:all .15s;white-space:nowrap}
.em-seg button.on{background:#0e7c86;color:#fff;box-shadow:0 2px 6px rgba(14,124,134,.28)}
.em-seg button:not(.on):hover{color:#0e7c86}
.em-filter{display:flex;gap:8px;align-items:center;flex-wrap:wrap;flex:1 1 320px;justify-content:flex-end}
.em-select,.em-cat-search{padding:9px 12px;border-radius:9px;border:1px solid #cbd6d3;font:13px ${FONT};background:#fff;color:#27403c;min-height:38px}
.em-select{flex:1 1 170px;min-width:150px;max-width:240px}
.em-cat-search{flex:1 1 130px;min-width:120px;max-width:180px}
.em-select:focus,.em-cat-search:focus,.em-seg button:focus-visible,.em-send:focus-visible,.em-search-input:focus{outline:2px solid #0e7c86;outline-offset:2px}
.em-clear{background:#e6f4f4;border:1px solid #bce1da;padding:8px 12px;border-radius:9px;font:600 12.5px ${FONT};color:#0e7c86;cursor:pointer;white-space:nowrap;min-height:38px}
.em-clear:hover{background:#d4eceb}
.em-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;align-items:start}
@media(max-width:1240px){.em-grid{grid-template-columns:1fr}}
.em-card{background:#fff;border:1px solid #dde4e2;border-radius:14px;overflow:hidden;box-shadow:0 2px 6px rgba(15,42,71,.04);display:flex;flex-direction:column}
.em-card-h{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid #e8eeec;gap:10px;flex-wrap:wrap;background:#fafcfb}
.em-card-h-left{display:flex;align-items:center;gap:8px;flex-shrink:0}
.em-card-h h3{margin:0;font-size:15.5px;font-weight:700;color:#0f2a47}
.em-count{font-weight:700;font-size:11.5px;color:#475569;background:#e8eef1;padding:3px 9px;border-radius:999px}
.em-search-input{flex:1 1 170px;min-width:150px;padding:8px 11px;border-radius:8px;border:1px solid #cbd6d3;font:13px ${FONT};background:#fff;color:#27403c}
.em-sel{font-size:11.5px;font-weight:700;padding:4px 10px;border-radius:999px;background:#eef2f4;color:#52636a;white-space:nowrap;flex-shrink:0;transition:all .15s}
.em-sel.has{background:#0e7c86;color:#fff}
.em-scroll{max-height:460px;overflow:auto;-webkit-overflow-scrolling:touch}
.em-table{width:100%;border-collapse:separate;border-spacing:0;font-size:13.5px;text-align:left;min-width:500px}
.em-table.is-vendors{min-width:380px}
.em-table th{position:sticky;top:0;z-index:2;background:#f5f8f7;color:#475569;font-weight:700;font-size:12px;padding:11px 14px;border-bottom:1px solid #dde4e2;white-space:nowrap}
.em-table td{padding:12px 14px;border-bottom:1px solid #eef2f1;vertical-align:middle}
.em-table tbody tr{cursor:pointer;transition:background .12s}
.em-table tbody tr:hover{background:#f2f9f9}
.em-table tbody tr.on{background:#e6f4f4}
.em-table tbody tr.on td:first-child{box-shadow:inset 3px 0 0 #0e7c86}
.em-table tbody tr:last-child td{border-bottom:0}
.em-chk{width:17px;height:17px;accent-color:#0e7c86;cursor:pointer}
.em-code{font-weight:700;color:#0e7c86;white-space:nowrap}
.em-tag{display:inline-block;background:#e8f3f3;color:#14524a;padding:3px 9px;border-radius:6px;font-size:12px;font-weight:600;margin-top:2px}
.em-price{font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}
.em-mail{color:#0b7a8c;font-size:13px;word-break:break-word}
.em-mail.none{color:#94a3b8;font-style:italic}
.em-empty{text-align:center;color:#64748b;padding:48px 16px!important;font-size:13.5px}
.em-dock{position:sticky;bottom:14px;z-index:25;margin-top:18px;background:rgba(255,255,255,.96);backdrop-filter:blur(10px);border:1px solid #d5e0df;border-radius:14px;box-shadow:0 10px 28px -6px rgba(15,42,71,.14)}
.em-dock-in{padding:14px 20px;display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap}
.em-sum{font-size:14px;color:#334155}
.em-sum b{color:#0e7c86}
.em-send{padding:11px 24px;font:600 14px ${FONT};background:linear-gradient(135deg,#0e7c86 0%,#14524a 100%);color:#fff;border:0;border-radius:10px;cursor:pointer;box-shadow:0 4px 12px rgba(14,124,134,.28);transition:transform .15s,opacity .15s;white-space:nowrap}
.em-send:hover:not(:disabled){opacity:.94;transform:translateY(-1px)}
.em-send:disabled{background:#cbd5e1;color:#64748b;box-shadow:none;cursor:not-allowed}
.em-toast{position:fixed;top:76px;right:20px;z-index:9999;padding:13px 18px;border-radius:12px;font-weight:600;font-size:13.5px;border:1px solid;box-shadow:0 12px 24px -6px rgba(0,0,0,.15);display:flex;align-items:center;gap:10px;max-width:420px}
.em-toast.success{background:#e3f6ee;color:#0b5a3e;border-color:#79d0aa}
.em-toast.error{background:#fdeaea;color:#8f1d1d;border-color:#f0a0a0}
.em-toast.info{background:#e4f2f8;color:#0a5670;border-color:#8cc9de}

@media(max-width:768px){
  .em-bar{padding:14px;gap:12px}
  .em-bar-intro{min-width:100%}
  .em-seg{width:100%;display:grid;grid-template-columns:1fr 1fr}
  .em-seg button{width:100%;text-align:center;padding:9px 10px;font-size:12.5px}
  .em-filter{width:100%;flex:1 1 100%;justify-content:stretch}
  .em-cat-search,.em-select{max-width:none;width:100%;flex:1 1 100%}
  .em-clear{width:100%}
  .em-card-h{padding:12px 14px}
  .em-search-input{order:3;flex:1 1 100%;width:100%}
  .em-scroll{max-height:380px}
  .em-dock{bottom:8px}
  .em-dock-in{padding:12px 14px;flex-direction:column;align-items:stretch;text-align:center}
  .em-send{width:100%;padding:12px 16px}
  .em-toast{left:14px;right:14px;top:72px;max-width:none}
}
`;

export default function EnquiryMapper() {
    const [mode, setMode] = useState('vendor-buying');
    const [leftList, setLeftList] = useState([]);
    const [vendorList, setVendorList] = useState([]);
    const [categories, setCategories] = useState([]);
    const navigate = useNavigate();
    const [selectedCategory, setSelectedCategory] = useState('');
    const [selectedLeftIds, setSelectedLeftIds] = useState([]);
    const [selectedVendorIds, setSelectedVendorIds] = useState([]);
    const [sending, setSending] = useState(false);
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

    // Search query states
    const [leftSearchQuery, setLeftSearchQuery] = useState('');
    const [vendorSearchQuery, setVendorSearchQuery] = useState('');
    const [categorySearchQuery, setCategorySearchQuery] = useState('');

    const isBuying = mode === 'vendor-buying';

    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 4000);
    };

    useEffect(() => {
        axios.get('/api/enquiry-categories')
            .then(res => setCategories(res.data))
            .catch(err => console.error("Failed to load categories:", err));
    }, []);

    useEffect(() => {
        const endpoint = isBuying ? 'api/buying' : 'api/selling';
        axios.get(`/${endpoint}${selectedCategory ? `?category=${encodeURIComponent(selectedCategory)}` : ''}`, { headers: getAuthHeaders() })
            .then(res => setLeftList(res.data))
            .catch(err => {
                if (err.response?.status === 401 || err.response?.status === 403) {
                    handleAuthError(err.response.status, navigate);
                }
                console.error(err);
            });
        setSelectedLeftIds([]);
        setLeftSearchQuery('');
    }, [isBuying, selectedCategory, navigate]);

    useEffect(() => {
        axios.get(`/api/potential-vendors${selectedCategory ? `?category=${encodeURIComponent(selectedCategory)}` : ''}`, { headers: getAuthHeaders() })
            .then(res => setVendorList(res.data))
            .catch(err => {
                if (err.response?.status === 401 || err.response?.status === 403) {
                    handleAuthError(err.response.status, navigate);
                }
                console.error(err);
            });
        setSelectedVendorIds([]);
        setVendorSearchQuery('');
    }, [selectedCategory, navigate]);

    const toggle = (setter, id) =>
        setter(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

    // Filter lists based on search queries
    const filteredLeftList = leftList.filter(item => 
        (item.ProdName || '').toLowerCase().includes(leftSearchQuery.toLowerCase())
    );

    const filteredVendorList = vendorList.filter(vendor => 
        (vendor.Company_Name || '').toLowerCase().includes(vendorSearchQuery.toLowerCase())
    );

    const filteredCategories = categories.filter(cat => 
        (cat || '').toLowerCase().includes(categorySearchQuery.toLowerCase())
    );

    const allLeft = filteredLeftList.length > 0 && filteredLeftList.every(i => selectedLeftIds.includes(i.Id));
    const allVendors = filteredVendorList.length > 0 && filteredVendorList.every(v => selectedVendorIds.includes(v.Id));
    const canSend = selectedLeftIds.length > 0 && selectedVendorIds.length > 0 && !sending;

    const enquiryLabel = isBuying ? 'buying enquiry' : 'selling enquiry';

    const handleSendNotification = async () => {
        if (selectedLeftIds.length === 0 || selectedVendorIds.length === 0) {
            showToast(`Please select at least one ${enquiryLabel} and one vendor.`, 'error');
            return;
        }
        setSending(true);
        showToast('Sending emails to vendors...', 'info');
        try {
            const payload = isBuying
                ? { buyerEnqIds: selectedLeftIds, vendorIds: selectedVendorIds, mode: 'vendor-buying' }
                : { sellerEnqIds: selectedLeftIds, vendorIds: selectedVendorIds, mode: 'vendor-selling' };
            const response = await axios.post('/api/send-enquiry-email', payload, { headers: getAuthHeaders() });
            showToast(response.data.message || 'Enquiries sent to the selected vendors.', 'success');
        } catch (error) {
            if (error.response?.status === 401 || error.response?.status === 403) {
                handleAuthError(error.response.status, navigate);
                return;
            }
            showToast('Could not send the emails. Check the console for details.', 'error');
            console.error(error);
        } finally {
            setSending(false);
        }
    };

    const toastIcon = toast.type === 'error' ? '⚠️' : toast.type === 'info' ? 'ℹ️' : '✅';

    return (
        <AdminLayout
            title="Buyer Seller Email Mapper"
            subtitle="Send buying or selling enquiries to vendors that match the category"
            activeKey="buyer-seller-email"
        >
        <div className="em-page">
            <style>{css}</style>

            {toast.show && (
                <div className={`em-toast ${toast.type}`} role="status">
                    <span>{toastIcon}</span>{toast.message}
                </div>
            )}

            <div className="em-wrap">
                <section className="em-bar">
                    <div className="em-bar-intro">
                        <h2>Buyer Seller Connect</h2>
                        <p>Send buying or selling enquiries to vendors that match the category.</p>
                    </div>

                    <div className="em-seg" role="tablist" aria-label="Enquiry type">
                        <button type="button" className={isBuying ? 'on' : ''} onClick={() => setMode('vendor-buying')}>
                            Buying enquiries
                        </button>
                        <button type="button" className={!isBuying ? 'on' : ''} onClick={() => setMode('vendor-selling')}>
                            Selling enquiries
                        </button>
                    </div>

                    <div className="em-filter">
                        <input
                            type="text"
                            className="em-cat-search"
                            placeholder="Filter categories..."
                            value={categorySearchQuery}
                            onChange={(e) => setCategorySearchQuery(e.target.value)}
                            aria-label="Filter categories search"
                        />
                        <select
                            className="em-select"
                            value={selectedCategory}
                            onChange={(e) => setSelectedCategory(e.target.value)}
                            aria-label="Filter by category"
                        >
                            <option value="">All categories</option>
                            {filteredCategories.map((cat, idx) => (
                                <option key={idx} value={cat}>{cat}</option>
                            ))}
                        </select>
                        {(selectedCategory || categorySearchQuery) && (
                            <button type="button" className="em-clear" onClick={() => { setSelectedCategory(''); setCategorySearchQuery(''); }}>
                                Clear ✕
                            </button>
                        )}
                    </div>
                </section>

                <div className="em-grid">
                    {/* Enquiries Block */}
                    <section className="em-card">
                        <div className="em-card-h">
                            <div className="em-card-h-left">
                                <h3>{isBuying ? 'Buying enquiries' : 'Selling enquiries'}</h3>
                                <span className="em-count">{leftList.length}</span>
                            </div>
                            <input
                                type="text"
                                className="em-search-input"
                                placeholder="Search by product name..."
                                value={leftSearchQuery}
                                onChange={(e) => setLeftSearchQuery(e.target.value)}
                            />
                            <span className={`em-sel ${selectedLeftIds.length ? 'has' : ''}`}>
                                {selectedLeftIds.length} selected
                            </span>
                        </div>
                        <div className="em-scroll">
                            <table className="em-table is-vendors">
                                <thead>
                                    <tr>
                                        <th style={{ width: 44 }}>
                                            <input
                                                type="checkbox"
                                                className="em-chk"
                                                aria-label="Select all enquiries"
                                                checked={allLeft}
                                                onChange={() => {
                                                    if (allLeft) {
                                                        setSelectedLeftIds(prev => prev.filter(id => !filteredLeftList.some(i => i.Id === id)));
                                                    } else {
                                                        const newIds = Array.from(new Set([...selectedLeftIds, ...filteredLeftList.map(i => i.Id)]));
                                                        setSelectedLeftIds(newIds);
                                                    }
                                                }}
                                            />
                                        </th>
                                        <th>{isBuying ? 'Enq No' : 'Offer No'}</th>
                                        <th>Product name</th>
                                        <th>Category</th>
                                        <th>{isBuying ? 'Target price' : 'Price / unit'}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredLeftList.length === 0 ? (
                                        <tr><td colSpan="5" className="em-empty">No enquiries found for this category.</td></tr>
                                    ) : (
                                        filteredLeftList.map(item => {
                                            const isChecked = selectedLeftIds.includes(item.Id);
                                            const catValue = isBuying ? item.ProdCat : item.ItemCat;
                                            const priceVal = isBuying ? item.TgtPrice : item.PricePerUnit;
                                            const codeVal = isBuying ? item.EnqNo : item.OfferNo;
                                            return (
                                                <tr key={item.Id} className={isChecked ? 'on' : ''} onClick={() => toggle(setSelectedLeftIds, item.Id)}>
                                                    <td onClick={(e) => e.stopPropagation()}>
                                                        <input type="checkbox" className="em-chk" checked={isChecked} onChange={() => toggle(setSelectedLeftIds, item.Id)} />
                                                    </td>
                                                    <td><span className="em-code">{codeVal || '-'}</span></td>
                                                    <td>{item.ProdName}</td>
                                                    <td>{catValue ? <span className="em-tag">{catValue}</span> : '-'}</td>
                                                    <td className="em-price">{priceVal ? `${priceVal} ${item.Currency || ''}` : '-'}</td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </section>

                    {/* Vendors Block */}
                    <section className="em-card">
                        <div className="em-card-h">
                            <div className="em-card-h-left">
                                <h3>Potential vendors</h3>
                                <span className="em-count">{vendorList.length}</span>
                            </div>
                            <input
                                type="text"
                                className="em-search-input"
                                placeholder="Search by vendor name..."
                                value={vendorSearchQuery}
                                onChange={(e) => setVendorSearchQuery(e.target.value)}
                            />
                            <span className={`em-sel ${selectedVendorIds.length ? 'has' : ''}`}>
                                {selectedVendorIds.length} selected
                            </span>
                        </div>
                        <div className="em-scroll">
                            <table className="em-table is-vendors">
                                <thead>
                                    <tr>
                                        <th style={{ width: 44 }}>
                                            <input
                                                type="checkbox"
                                                className="em-chk"
                                                aria-label="Select all vendors"
                                                checked={allVendors}
                                                onChange={() => {
                                                    if (allVendors) {
                                                        setSelectedVendorIds(prev => prev.filter(id => !filteredVendorList.some(v => v.Id === id)));
                                                    } else {
                                                        const newIds = Array.from(new Set([...selectedVendorIds, ...filteredVendorList.map(v => v.Id)]));
                                                        setSelectedVendorIds(newIds);
                                                    }
                                                }}
                                            />
                                        </th>
                                        <th>Vendor / Category</th>
                                        <th>Email</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredVendorList.length === 0 ? (
                                        <tr><td colSpan="3" className="em-empty">No vendors found for this category.</td></tr>
                                    ) : (
                                        filteredVendorList.map(vendor => {
                                            const isChecked = selectedVendorIds.includes(vendor.Id);
                                            return (
                                                <tr key={vendor.Id} className={isChecked ? 'on' : ''} onClick={() => toggle(setSelectedVendorIds, vendor.Id)}>
                                                    <td onClick={(e) => e.stopPropagation()}>
                                                        <input type="checkbox" className="em-chk" checked={isChecked} onChange={() => toggle(setSelectedVendorIds, vendor.Id)} />
                                                    </td>
                                                    <td>
                                                        <strong>{vendor.Company_Name}</strong><br/>
                                                        {vendor.Category ? <span className="em-tag">{vendor.Category}</span> : '-'}
                                                    </td>
                                                    <td className={`em-mail ${vendor.Email ? '' : 'none'}`}>{vendor.Email || 'No email'}</td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </section>
                </div>
            </div>

            {/* Sticky action bar */}
            <div className="em-dock">
                <div className="em-dock-in">
                    <div className="em-sum">
                        <b>{selectedLeftIds.length}</b> {isBuying ? 'buying' : 'selling'} {selectedLeftIds.length === 1 ? 'enquiry' : 'enquiries'} to{' '}
                        <b>{selectedVendorIds.length}</b> {selectedVendorIds.length === 1 ? 'vendor' : 'vendors'}
                    </div>
                    <button type="button" className="em-send" onClick={handleSendNotification} disabled={!canSend}>
                        {sending ? 'Sending...' : `Send ${isBuying ? 'buying' : 'selling'} enquiries`}
                    </button>
                </div>
            </div>
        </div>
        </AdminLayout>
    );
}