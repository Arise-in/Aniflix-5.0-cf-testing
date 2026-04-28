import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { firestoreService } from '@/lib/firestoreService';
import { useAuth } from '@/components/providers/AuthContext';
import Image from 'next/image';

const statusOptions = [
    { name: 'Watching', value: 'watching' },
    { name: 'Plan to watch', value: 'planned' },
    { name: 'Completed', value: 'completed' },
    { name: 'Rewatching', value: 'rewatching' },
    { name: 'Paused', value: 'paused' },
    { name: 'Dropped', value: 'dropped' },
];

const TrashIcon = () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: 18, height: 18 }}>
        <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        <line x1="10" y1="11" x2="10" y2="17" />
        <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
);

const CloseIcon = () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ width: 16, height: 16 }}>
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
);

function Addtolist({ list, eplength, Handlelist, id, setList, title, coverImage, genres, isAdult }) {
    const { user } = useAuth();
    const [status, setStatus] = useState(list?.status || '');
    const [score, setScore] = useState(list?.score ?? 0);
    const [progress, setProgress] = useState(list?.progress ?? 0);
    const [startDate, setStartDate] = useState(list?.startDate || '');
    const [finishDate, setFinishDate] = useState(list?.finishDate || '');
    const [rewatches, setRewatches] = useState(list?.repeat ?? 0);
    const [notes, setNotes] = useState(list?.notes || '');
    const [mounted, setMounted] = useState(false);

    useEffect(() => { setMounted(true); }, []);

    useEffect(() => {
        if (user && id && !list) {
            firestoreService.getAnimeStatus(user.uid, id).then(data => {
                if (data) setList(data);
            });
        }
    }, [user, id, list, setList]);

    useEffect(() => {
        if (list) {
            setStatus(list.status || '');
            setScore(list.score ?? 0);
            setProgress(list.progress ?? 0);
            setStartDate(list.startDate || '');
            setFinishDate(list.finishDate || '');
            setRewatches(list.repeat ?? 0);
            setNotes(list.notes || '');
        }
    }, [list]);

    useEffect(() => {
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = prev; };
    }, []);

    const handleProgressChange = (e) => {
        const v = parseInt(e.target.value) || 0;
        if (v > eplength) toast.error(`Progress cannot exceed ${eplength}`);
        else setProgress(v);
    };

    const handleScoreChange = (e) => {
        const v = parseFloat(e.target.value) || 0;
        if (v > 10) toast.error('Score cannot exceed 10');
        else setScore(v);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!user) { toast.error('You must be logged in'); return; }
        try {
            const data = {
                progress: Number(progress) || 0,
                status: status || 'planned',
                score: Number(score) || 0,
                startDate: startDate || null,
                finishDate: finishDate || null,
                repeat: Number(rewatches) || 0,
                notes: notes || null,
                title: title || list?.title || null,
                coverImage: coverImage || list?.coverImage || null,
                genres: Array.isArray(genres) ? genres : (Array.isArray(list?.genres) ? list.genres : []),
                isAdult: Boolean(isAdult ?? list?.isAdult),
            };
            await firestoreService.markAnimeStatus(user.uid, id, data.status, data);
            setList({ id, ...data });
            toast.success('List entry updated');
            Handlelist();
        } catch (err) {
            toast.error('Something went wrong');
            console.error(err);
        }
    };

    const deleteList = async () => {
        if (!user) return;
        try {
            await firestoreService.removeFromWatchlist(user.uid, id);
            setList(null);
            toast.success('List entry deleted');
            Handlelist();
        } catch (err) {
            toast.error('Something went wrong');
        }
    };

    const fieldStyle = {
        width: '100%',
        background: 'rgba(255,255,255,0.05)',
        color: 'white',
        fontSize: 14,
        borderRadius: 8,
        padding: '0 12px',
        height: 42,
        border: '1px solid rgba(255,255,255,0.1)',
        outline: 'none',
        colorScheme: 'dark',
        boxSizing: 'border-box',
        fontFamily: 'inherit',
    };

    const labelStyle = {
        display: 'block',
        fontSize: 12,
        fontWeight: 500,
        color: 'rgba(255,255,255,0.45)',
        marginBottom: 6,
    };

    const modal = (
        <div style={{ position: 'fixed', inset: 0, zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {/* Backdrop */}
            <div
                onClick={Handlelist}
                style={{
                    position: 'absolute', inset: 0,
                    background: 'rgba(0,0,0,0.6)',
                    backdropFilter: 'blur(16px)',
                    WebkitBackdropFilter: 'blur(16px)',
                }}
            />

            {/* ======= DESKTOP CARD ======= */}
            <div
                onClick={e => e.stopPropagation()}
                className="atl-desktop"
                style={{
                    position: 'relative', zIndex: 1,
                    display: 'flex', flexDirection: 'row',
                    background: '#111115',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: 16,
                    overflow: 'hidden',
                    width: '100%', maxWidth: 780,
                    boxShadow: '0 24px 80px rgba(0,0,0,0.8)',
                }}
            >
                {/* Poster */}
                <div style={{ width: 185, flexShrink: 0, position: 'relative', alignSelf: 'stretch' }}>
                    <Image src={coverImage} fill alt={title} style={{ objectFit: 'cover' }} />
                </div>

                {/* Form */}
                <div style={{ flex: 1, padding: '28px 28px 24px 28px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                    <h2 style={{ fontSize: 20, fontWeight: 700, color: 'white', margin: '0 0 20px 0', lineHeight: 1.3 }}>
                        {title}
                    </h2>

                    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                        {/* Row 1: Status / Start date / End date */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 16 }}>
                            <div>
                                <label style={labelStyle}>Status</label>
                                <select value={status} onChange={e => setStatus(e.target.value)}
                                    style={{ ...fieldStyle, cursor: 'pointer', appearance: 'none', backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23ffffff55' stroke-width='2.5'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`, backgroundRepeat: 'no-repeat', backgroundPosition: 'right 12px center', backgroundSize: 16, paddingRight: 34 }}
                                >
                                    <option value="" disabled>Select status</option>
                                    {statusOptions.map(o => <option key={o.value} value={o.value}>{o.name}</option>)}
                                </select>
                            </div>
                            <div>
                                <label style={labelStyle}>Start date</label>
                                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} style={fieldStyle} />
                            </div>
                            <div>
                                <label style={labelStyle}>End date</label>
                                <input type="date" value={finishDate} onChange={e => setFinishDate(e.target.value)} style={fieldStyle} />
                            </div>
                        </div>

                        {/* Row 2: Score / Episodes / Rewatches */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 16 }}>
                            <div>
                                <label style={labelStyle}>Score</label>
                                <input type="number" min="0" max="10" step="0.1" value={score} onChange={handleScoreChange} style={fieldStyle} placeholder="0" />
                            </div>
                            <div>
                                <label style={labelStyle}>Episode watched</label>
                                <input type="number" min="0" value={progress} onChange={handleProgressChange} style={fieldStyle} placeholder="0" />
                            </div>
                            <div>
                                <label style={labelStyle}>Total rewatches</label>
                                <input type="number" min="0" value={rewatches} onChange={e => setRewatches(e.target.value)} style={fieldStyle} placeholder="0" />
                            </div>
                        </div>

                        {/* Notes */}
                        <div style={{ marginBottom: 20 }}>
                            <label style={labelStyle}>Notes</label>
                            <textarea
                                value={notes}
                                onChange={e => setNotes(e.target.value)}
                                placeholder="Add a note."
                                rows={3}
                                style={{ ...fieldStyle, height: 'auto', padding: '10px 12px', resize: 'vertical', lineHeight: 1.5 }}
                            />
                        </div>

                        {/* Actions */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto' }}>
                            {list?.status != null ? (
                                <button type="button" onClick={deleteList}
                                    style={{ width: 38, height: 38, borderRadius: 8, background: 'rgba(239,68,68,0.12)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                                    <TrashIcon />
                                </button>
                            ) : <div />}
                            <div style={{ display: 'flex', gap: 10 }}>
                                <button type="button" onClick={Handlelist}
                                    style={{ height: 38, padding: '0 20px', borderRadius: 8, background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.6)', border: '1px solid rgba(255,255,255,0.08)', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                                    Cancel
                                </button>
                                <button type="submit"
                                    style={{ height: 38, padding: '0 20px', borderRadius: 8, background: 'white', color: 'black', border: 'none', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                                    Save changes
                                </button>
                            </div>
                        </div>
                    </form>
                </div>
            </div>

            {/* ======= MOBILE BOTTOM SHEET ======= */}
            <div
                onClick={e => e.stopPropagation()}
                className="atl-mobile"
                style={{
                    position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 1,
                    background: '#111115',
                    borderTop: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '24px 24px 0 0',
                    display: 'flex', flexDirection: 'column',
                    maxHeight: '92dvh',
                    boxShadow: '0 -20px 60px rgba(0,0,0,0.7)',
                    overflow: 'hidden',
                }}
            >
                {/* Banner */}
                <div style={{ position: 'relative', height: 120, flexShrink: 0 }}>
                    <Image src={coverImage} fill alt={title} style={{ objectFit: 'cover', opacity: 0.5 }} />
                    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, #111115 0%, rgba(17,17,21,0.4) 60%, transparent 100%)' }} />
                    <button onClick={Handlelist}
                        style={{ position: 'absolute', top: 12, right: 12, width: 32, height: 32, borderRadius: '50%', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 10 }}>
                        <CloseIcon />
                    </button>
                </div>

                {/* Scrollable content */}
                <div style={{ overflowY: 'auto', padding: '0 20px', paddingBottom: 'calc(28px + env(safe-area-inset-bottom))', flex: 1 }}>
                    <h2 style={{ fontSize: 20, fontWeight: 700, color: 'white', margin: '16px 0 20px 0', lineHeight: 1.3 }}>{title}</h2>

                    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <div>
                            <label style={labelStyle}>Status</label>
                            <select value={status} onChange={e => setStatus(e.target.value)}
                                style={{ ...fieldStyle, cursor: 'pointer', appearance: 'none', backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23ffffff55' stroke-width='2.5'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`, backgroundRepeat: 'no-repeat', backgroundPosition: 'right 14px center', backgroundSize: 16, paddingRight: 34 }}>
                                <option value="" disabled>Select status</option>
                                {statusOptions.map(o => <option key={o.value} value={o.value}>{o.name}</option>)}
                            </select>
                        </div>
                        <div>
                            <label style={labelStyle}>Start date</label>
                            <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} style={fieldStyle} />
                        </div>
                        <div>
                            <label style={labelStyle}>End date</label>
                            <input type="date" value={finishDate} onChange={e => setFinishDate(e.target.value)} style={fieldStyle} />
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                            <div>
                                <label style={labelStyle}>Score</label>
                                <input type="number" min="0" max="10" step="0.1" value={score} onChange={handleScoreChange} style={fieldStyle} placeholder="0" />
                            </div>
                            <div>
                                <label style={labelStyle}>Episodes</label>
                                <input type="number" min="0" value={progress} onChange={handleProgressChange} style={fieldStyle} placeholder="0" />
                            </div>
                            <div>
                                <label style={labelStyle}>Repeat</label>
                                <input type="number" min="0" value={rewatches} onChange={e => setRewatches(e.target.value)} style={fieldStyle} placeholder="0" />
                            </div>
                        </div>
                        <div>
                            <label style={labelStyle}>Notes</label>
                            <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Add a note."
                                rows={3}
                                style={{ ...fieldStyle, height: 'auto', padding: '10px 12px', resize: 'none', lineHeight: 1.5 }} />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8 }}>
                            {list?.status != null ? (
                                <button type="button" onClick={deleteList}
                                    style={{ width: 42, height: 42, borderRadius: 10, background: 'rgba(239,68,68,0.12)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                                    <TrashIcon />
                                </button>
                            ) : <div />}
                            <div style={{ display: 'flex', gap: 10 }}>
                                <button type="button" onClick={Handlelist}
                                    style={{ height: 42, padding: '0 20px', borderRadius: 10, background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.6)', border: '1px solid rgba(255,255,255,0.08)', fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                                    Cancel
                                </button>
                                <button type="submit"
                                    style={{ height: 42, padding: '0 22px', borderRadius: 10, background: 'white', color: 'black', border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                                    Save changes
                                </button>
                            </div>
                        </div>
                    </form>
                </div>
            </div>

            <style>{`
                .atl-desktop { display: flex !important; }
                .atl-mobile  { display: none !important; }
                @media (max-width: 639px) {
                    .atl-desktop { display: none !important; }
                    .atl-mobile  { display: flex !important; }
                }
            `}</style>
        </div>
    );

    if (!mounted) return null;
    return createPortal(modal, document.body);
}

export default Addtolist;
