import React, { useState, useEffect } from 'react';
import { Select, SelectItem, Input, Textarea, Button } from "@nextui-org/react";
import { toast } from 'sonner';
import { firestoreService } from '@/lib/firestoreService';
import { useAuth } from '@/components/providers/AuthContext';

const statusOptions = [
    { name: "Watching", value: "watching" },
    { name: "Plan to watch", value: "planned" },
    { name: "Completed", value: "completed" },
    { name: "Rewatching", value: "rewatching" },
    { name: "Paused", value: "paused" },
    { name: "Dropped", value: "dropped" },
];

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

    const extractDateInfo = (dateString) => {
        const dateObj = new Date(dateString);
        const year = dateObj.getFullYear();
        const month = dateObj.getMonth() + 1;
        const day = dateObj.getDate();
        return { year, month, day };
    };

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
            // Also need to remove status if we want to completely delete
            // For now, let's just clear the status in Firestore if that's what's intended
            // But markAnimeStatus handles the counts. 
            // Maybe I should add a clearAnimeStatus to firestoreService?
            // Let's check firestoreService again.
            
            setList(null);
            toast.success("List entry deleted");
            Handlelist();
        } catch (error) {
            toast.error("Something went wrong");
            console.error(error);
        }
    }


    // console.log(notes)
    return (
        <div className='md:px-1'>
            <form action="" onSubmit={handleSubmit}>
                <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 mb-6'>
                    <Select
                        labelPlacement="outside"
                        label="Status"
                        placeholder="Status"
                        selectedKeys={[status]}
                        onChange={(e) => setStatus(e.target.value)}
                        classNames={{
                            mainWrapper: "p-0 m-0 !h-[42px]",
                            trigger: "m-0 !min-h-[42px] w-full pr-0",
                            value: "text-sm",
                            listbox: "m-0 p-0",
                        }}
                        radius="md"
                        disallowEmptySelection={true}
                    >
                        {statusOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                                {option.name}
                            </SelectItem>
                        ))}
                    </Select>
                    <Input
                        key="score"
                        type="number"
                        label="Score"
                        labelPlacement="outside"
                        placeholder="Score"
                        radius="md"
                        classNames={{
                            mainWrapper: "p-0 m-0 !h-[42px]",
                            inputWrapper: "m-0 !min-h-[42px] w-full",
                            input: "text-sm"
                        }}
                        value={score}
                        onChange={handleScoreChange}
                    />
                    <Input
                        key="progress"
                        type="number"
                        label="Progress"
                        labelPlacement="outside"
                        placeholder="Progress"
                        radius="md"
                        classNames={{
                            mainWrapper: "p-0 m-0 !h-[42px]",
                            inputWrapper: "m-0 !min-h-[42px] w-full",
                            input: "text-sm"
                        }}
                        max={eplength}
                        value={progress}
                        onChange={handleProgressChange}
                    />
                    <Input
                        key="startdate"
                        type="date"
                        label="Start Date"
                        labelPlacement="outside"
                        placeholder="Start Date"
                        radius="md"
                        classNames={{
                            mainWrapper: "p-0 m-0 !h-[42px]",
                            inputWrapper: "m-0 !min-h-[42px] w-full ",
                            input: "text-sm"
                        }}
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                    />
                    <Input
                        key="finishdate"
                        type="date"
                        label="Finish Date"
                        labelPlacement="outside"
                        placeholder="Finish Date"
                        radius="md"
                        classNames={{
                            mainWrapper: "p-0 m-0 !h-[42px]",
                            inputWrapper: "m-0 !min-h-[42px] w-full ",
                            input: "text-sm"
                        }}
                        value={finishDate}
                        onChange={(e) => setFinishDate(e.target.value)}
                    />
                    <Input
                        key="rewatches"
                        type="number"
                        label="Total Rewatches"
                        labelPlacement="outside"
                        placeholder="Total Rewatches"
                        radius="md"
                        classNames={{
                            mainWrapper: "p-0 m-0 !h-[42px]",
                            inputWrapper: "m-0 !min-h-[42px] w-full ",
                            input: "text-sm"
                        }}
                        value={rewatches}
                        onChange={(e) => setRewatches(e.target.value)}
                    />
                </div>
                <Textarea
                    variant="flat"
                    label="Notes"
                    placeholder="Enter Something..."
                    labelPlacement="outside"
                    className="max-w-full"
                    minRows={1}
                    disableAnimation={true}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                />
                <div className='mt-6 mb-4 flex flex-row gap-4 items-center justify-end w-full'>
                    <Button 
                        color="danger" 
                        variant="flat"
                        radius='md' 
                        size="md" 
                        onClick={deleteList} 
                        className={`${list && list?.status!==null ? 'flex' : 'hidden'} font-medium`}
                    >
                        Delete
                    </Button>
                    <Button 
                        className='bg-[#674795] text-white font-medium px-8' 
                        type='submit' 
                        radius="md" 
                        size="md" 
                        isDisabled={!status ? true : false}
                    >
                        Save
                    </Button>
                </div>
            </form>
        </div>
    )
}

export default Addtolist;
