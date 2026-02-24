import React, { useState, useEffect } from 'react';
import { Select, SelectItem, Input, Textarea, Button } from "@nextui-org/react";
import { toast } from 'sonner';
import { firestoreService } from '@/lib/firestoreService';
import { useAuth } from '@/components/providers/AuthContext';
import Image from 'next/image';

const statusOptions = [
    { name: "Watching", value: "watching" },
    { name: "Plan to watch", value: "planned" },
    { name: "Completed", value: "completed" },
    { name: "Rewatching", value: "rewatching" },
    { name: "Paused", value: "paused" },
    { name: "Dropped", value: "dropped" },
];

const TrashIcon = () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-[16px] h-[16px]">
        <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        <line x1="10" y1="11" x2="10" y2="17" />
        <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
);

function Addtolist({ list, eplength, Handlelist, id, setList, title, coverImage }) {
    const { user } = useAuth();
    const [status, setStatus] = useState(list?.status || '');
    const [score, setScore] = useState(list?.score || 0);
    const [progress, setProgress] = useState(list?.progress || 0);
    const [startDate, setStartDate] = useState(list?.startDate || '');
    const [finishDate, setFinishDate] = useState(list?.finishDate || '');
    const [rewatches, setRewatches] = useState(list?.repeat || 0);
    const [notes, setNotes] = useState(list?.notes || '');

    useEffect(() => {
        if (user && id && !list) {
            const fetchStatus = async () => {
                const data = await firestoreService.getAnimeStatus(user.uid, id);
                if (data) setList(data);
            };
            fetchStatus();
        }
    }, [user, id, list, setList]);

    const handleProgressChange = (e) => {
        const newProgress = e.target.value;
        if (newProgress > eplength) {
            toast.error(`Progress cannot exceed the maximum value ${eplength}`);
        } else {
            setProgress(newProgress);
        }
    };

    const handleScoreChange = (e) => {
        const newScore = e.target.value;
        if (newScore > 10) {
            toast.error("Score cannot exceed 10");
        } else {
            setScore(newScore);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!user) {
            toast.error("You must be logged in to manage your list");
            return;
        }

        try {
            const animeListData = {
                progress: Number(progress) || 0,
                status: status || null,
                score: Number(score) || 0,
                startDate: startDate || null,
                finishDate: finishDate || null,
                repeat: Number(rewatches) || 0,
                notes: notes || null,
                title: title || list?.title || null,
                coverImage: coverImage || list?.coverImage || null,
            };

            await firestoreService.markAnimeStatus(user.uid, id, status, animeListData);

            const updatedEntry = {
                id: id,
                ...animeListData
            };
            setList(updatedEntry);

            toast.success("List entry updated");
            Handlelist();
        } catch (error) {
            toast.error("Something went wrong");
            console.error(error);
        }
    }

    const deleteList = async () => {
        if (!user) return;
        try {
            await firestoreService.removeFromWatchlist(user.uid, id);
            setList(null);
            toast.success("List entry deleted");
            Handlelist();
        } catch (error) {
            toast.error("Something went wrong");
            console.error(error);
        }
    }


    return (
        <div className="flex flex-col sm:flex-row gap-6 w-full">
            {/* Left: Poster */}
            {coverImage && (
                <div className="hidden sm:block w-[180px] lg:w-[230px] shrink-0">
                    <div className="w-full aspect-[2/3] relative rounded-xl overflow-hidden shadow-lg border border-white/10">
                        <Image src={coverImage} alt={title || "Cover"} fill className="object-cover" />
                    </div>
                </div>
            )}

            {/* Right: Info and Form */}
            <div className="flex-1 flex flex-col w-full min-w-0">
                <h2 className="text-[18px] lg:text-[20px] font-bold text-white mb-5 leading-tight pr-4">
                    {title}
                </h2>
                <form action="" onSubmit={handleSubmit} className="flex flex-col flex-1">
                    <div className='grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-4 mb-4'>
                        <Select
                            label="Status"
                            labelPlacement="outside"
                            placeholder="Status"
                            selectedKeys={[status]}
                            onChange={(e) => setStatus(e.target.value)}
                            classNames={{
                                trigger: "bg-[#18181b] border border-transparent hover:border-white/10 w-full min-h-10",
                                listbox: "p-0",
                                label: "text-white/60 text-[12px] font-medium pb-1"
                            }}
                            radius="md"
                            size="sm"
                            disallowEmptySelection={true}
                        >
                            {statusOptions.map((option) => (
                                <SelectItem key={option.value} value={option.value}>
                                    {option.name}
                                </SelectItem>
                            ))}
                        </Select>

                        <Input
                            key="startdate"
                            type="date"
                            label="Start date"
                            labelPlacement="outside"
                            placeholder="dd-mm-yyyy"
                            radius="md"
                            variant="flat"
                            classNames={{
                                inputWrapper: "bg-[#18181b] border border-transparent hover:border-white/10 w-full min-h-10",
                                label: "text-white/60 text-[12px] font-medium pb-1"
                            }}
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                        />
                        <Input
                            key="finishdate"
                            type="date"
                            label="End date"
                            labelPlacement="outside"
                            placeholder="dd-mm-yyyy"
                            radius="md"
                            variant="flat"
                            classNames={{
                                inputWrapper: "bg-[#18181b] border border-transparent hover:border-white/10 w-full min-h-10",
                                label: "text-white/60 text-[12px] font-medium pb-1"
                            }}
                            value={finishDate}
                            onChange={(e) => setFinishDate(e.target.value)}
                        />

                        <Input
                            key="score"
                            type="number"
                            label="Score"
                            labelPlacement="outside"
                            placeholder="0"
                            radius="md"
                            variant="flat"
                            classNames={{
                                inputWrapper: "bg-[#18181b] border border-transparent hover:border-white/10 w-full min-h-10",
                                label: "text-white/60 text-[12px] font-medium pb-1"
                            }}
                            value={score}
                            onChange={handleScoreChange}
                        />

                        <Input
                            key="progress"
                            type="number"
                            label="Episode watched"
                            labelPlacement="outside"
                            placeholder="0"
                            radius="md"
                            variant="flat"
                            classNames={{
                                inputWrapper: "bg-[#18181b] border border-transparent hover:border-white/10 w-full min-h-10",
                                label: "text-white/60 text-[12px] font-medium pb-1"
                            }}
                            max={eplength}
                            value={progress}
                            onChange={handleProgressChange}
                        />

                        <Input
                            key="rewatches"
                            type="number"
                            label="Total rewatches"
                            labelPlacement="outside"
                            placeholder="0"
                            radius="md"
                            variant="flat"
                            classNames={{
                                inputWrapper: "bg-[#18181b] border border-transparent hover:border-white/10 w-full min-h-10",
                                label: "text-white/60 text-[12px] font-medium pb-1"
                            }}
                            value={rewatches}
                            onChange={(e) => setRewatches(e.target.value)}
                        />
                    </div>

                    <Textarea
                        variant="flat"
                        label="Notes"
                        placeholder="Add a note."
                        labelPlacement="outside"
                        className="max-w-full mb-6"
                        minRows={2}
                        disableAnimation={true}
                        classNames={{
                            inputWrapper: "bg-[#18181b] border border-transparent hover:border-white/10 text-[13px]",
                            label: "text-white/60 text-[12px] font-medium pb-1"
                        }}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                    />

                    <div className='mt-auto flex justify-between items-center w-full'>
                        <Button
                            isIconOnly
                            color="danger"
                            variant="flat"
                            radius='md'
                            size="md"
                            onClick={deleteList}
                            className={`bg-red-500/10 text-red-500 hover:bg-red-500/20 ${list && list?.status !== null ? 'flex' : 'invisible'}`}
                        >
                            <TrashIcon />
                        </Button>
                        <div className="flex gap-2.5">
                            <Button
                                variant="light"
                                className='text-white/70 font-medium px-4 bg-white/5 hover:bg-white/10 hover:text-white'
                                radius="md"
                                size="md"
                                onClick={Handlelist}
                            >
                                Cancel
                            </Button>
                            <Button
                                className='bg-white text-black hover:bg-white/90 font-bold px-6 border-none'
                                type='submit'
                                variant="solid"
                                radius="md"
                                size="md"
                                isDisabled={!status}
                            >
                                Save changes
                            </Button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    )
}

export default Addtolist;
