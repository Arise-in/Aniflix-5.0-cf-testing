import React, { useState, useEffect } from 'react';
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
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-[16px] h-[16px]">
        <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        <line x1="10" y1="11" x2="10" y2="17" />
        <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
);

/* Shared input style — dark bg, subtle border, white text */
const inputCls = `
  w-full bg-[#18181b] text-white text-[13px] font-medium
  rounded-md px-3 h-10 border border-white/8
  hover:border-white/15 focus:outline-none focus:border-white/25
  placeholder-white/25 transition-colors
  [color-scheme:dark]
`.trim();

const labelCls = "block text-[12px] font-medium text-white/55 mb-1.5";

function Addtolist({ list, eplength, Handlelist, id, setList, title, coverImage, genres, isAdult }) {
    const { user } = useAuth();
    const [status, setStatus] = useState(list?.status || '');
    const [score, setScore] = useState(list?.score ?? 0);
    const [progress, setProgress] = useState(list?.progress ?? 0);
    const [startDate, setStartDate] = useState(list?.startDate || '');
    const [finishDate, setFinishDate] = useState(list?.finishDate || '');
    const [rewatches, setRewatches] = useState(list?.repeat ?? 0);
    const [notes, setNotes] = useState(list?.notes || '');

    useEffect(() => {
        if (user && id && !list) {
            firestoreService.getAnimeStatus(user.uid, id).then(data => {
                if (data) setList(data);
            });
        }
    }, [user, id, list, setList]);

    // Sync local state when list prop changes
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

    const handleProgressChange = (e) => {
        const v = e.target.value;
        if (v > eplength) { toast.error(`Progress cannot exceed ${eplength}`); }
        else setProgress(v);
    };

    const handleScoreChange = (e) => {
        const v = e.target.value;
        if (v > 10) { toast.error('Score cannot exceed 10'); }
        else setScore(v);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!user) { toast.error('You must be logged in'); return; }
        try {
            const data = {
                progress: Number(progress) || 0,
                status: status || null,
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
            await firestoreService.markAnimeStatus(user.uid, id, status, data);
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

    return (
        <div className="flex flex-row gap-0 w-full min-h-0" style={{ minHeight: 0 }}>
            {/* ── Left: Poster ── */}
            {coverImage && (
                <div className="shrink-0 self-stretch" style={{ width: 200 }}>
                    <div className="w-full h-full relative rounded-l-xl overflow-hidden" style={{ minHeight: 300 }}>
                        <Image
                            src={coverImage}
                            alt={title || 'Cover'}
                            fill
                            className="object-cover"
                            sizes="200px"
                        />
                    </div>
                </div>
            )}

            {/* ── Right: Title + Form ── */}
            <div className="flex-1 flex flex-col min-w-0 px-6 pt-5 pb-5">
                {/* Title */}
                <h2 className="text-[22px] font-bold text-white leading-tight mb-6 pr-6">
                    {title}
                </h2>

                <form onSubmit={handleSubmit} className="flex flex-col flex-1 gap-0">
                    {/* Row 1: Status | Start date | End date */}
                    <div className="grid grid-cols-3 gap-4 mb-4">
                        <div>
                            <label className={labelCls}>Status</label>
                            <select
                                value={status}
                                onChange={e => setStatus(e.target.value)}
                                className={inputCls + ' cursor-pointer appearance-none pr-8'}
                                style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23ffffff66' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`, backgroundRepeat: 'no-repeat', backgroundPosition: 'right 10px center', backgroundSize: '16px' }}
                            >
                                <option value="" disabled>Status</option>
                                {statusOptions.map(o => (
                                    <option key={o.value} value={o.value}>{o.name}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className={labelCls}>Start date</label>
                            <input
                                type="date"
                                value={startDate}
                                onChange={e => setStartDate(e.target.value)}
                                className={inputCls}
                                placeholder="dd-mm-yyyy"
                            />
                        </div>
                        <div>
                            <label className={labelCls}>End date</label>
                            <input
                                type="date"
                                value={finishDate}
                                onChange={e => setFinishDate(e.target.value)}
                                className={inputCls}
                                placeholder="dd-mm-yyyy"
                            />
                        </div>
                    </div>

                    {/* Row 2: Score | Episode watched | Total rewatches */}
                    <div className="grid grid-cols-3 gap-4 mb-4">
                        <div>
                            <label className={labelCls}>Score</label>
                            <input
                                type="number"
                                min="0"
                                max="10"
                                value={score}
                                onChange={handleScoreChange}
                                className={inputCls}
                                placeholder="0"
                            />
                        </div>
                        <div>
                            <label className={labelCls}>Episode watched</label>
                            <input
                                type="number"
                                min="0"
                                value={progress}
                                onChange={handleProgressChange}
                                className={inputCls}
                                placeholder="0"
                            />
                        </div>
                        <div>
                            <label className={labelCls}>Total rewatches</label>
                            <input
                                type="number"
                                min="0"
                                value={rewatches}
                                onChange={e => setRewatches(e.target.value)}
                                className={inputCls}
                                placeholder="0"
                            />
                        </div>
                    </div>

                    {/* Notes */}
                    <div className="mb-6">
                        <label className={labelCls}>Notes</label>
                        <textarea
                            value={notes}
                            onChange={e => setNotes(e.target.value)}
                            placeholder="Add a note."
                            rows={3}
                            className={`
                                w-full bg-[#18181b] text-white text-[13px] font-medium
                                rounded-md px-3 py-2.5 border border-white/8
                                hover:border-white/15 focus:outline-none focus:border-white/25
                                placeholder-white/25 transition-colors resize-none
                            `}
                        />
                    </div>

                    {/* Footer: delete | cancel + save */}
                    <div className="mt-auto flex justify-between items-center">
                        <button
                            type="button"
                            onClick={deleteList}
                            className={`w-9 h-9 rounded-md flex items-center justify-center bg-red-500/10 text-red-500 hover:bg-red-500/20 transition-colors ${list && list?.status !== null ? 'flex' : 'invisible'}`}
                        >
                            <TrashIcon />
                        </button>
                        <div className="flex items-center gap-2.5">
                            <button
                                type="button"
                                onClick={Handlelist}
                                className="h-9 px-5 rounded-md bg-white/8 text-white/70 hover:bg-white/12 hover:text-white text-[13px] font-medium transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={!status}
                                className="h-9 px-6 rounded-md bg-white text-black text-[13px] font-bold hover:bg-white/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                Save changes
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default Addtolist;
