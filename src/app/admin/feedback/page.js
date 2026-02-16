"use client"
import React, { useEffect, useState } from 'react';
import Navbarcomponent from "@/components/navbar/Navbar";
import { getFeedbacks, deletFeedback } from '@/actions/feedback';
import { Button, Card, CardBody, Divider, Chip, Tooltip } from "@nextui-org/react";
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';

export default function FeedbackAdminPage() {
    const [feedbacks, setFeedbacks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState({
        total: 0,
        critical: 0,
        high: 0,
        bug: 0
    });

    const calculateStats = (data) => {
        setStats({
            total: data.length,
            critical: data.filter(f => f.severity === 'Critical').length,
            high: data.filter(f => f.severity === 'High').length,
            bug: data.filter(f => f.type === 'Bug Report').length
        });
    };

    const fetchFeedbacks = async () => {
        setLoading(true);
        try {
            const data = await getFeedbacks();
            if (Array.isArray(data)) {
                setFeedbacks(data);
                calculateStats(data);
            } else {
                setFeedbacks([]);
            }
        } catch (error) {
            console.error("Error fetching feedbacks:", error);
            toast.error("Failed to load feedbacks");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchFeedbacks();
    }, []);

    const handleDelete = async (id) => {
        if (!confirm("Are you sure you want to delete this feedback?")) return;
        
        try {
            const res = await deletFeedback(id);
            toast.success(res.message);
            fetchFeedbacks();
        } catch (error) {
            console.error("Error deleting feedback:", error);
            toast.error("Failed to delete feedback");
        }
    };

    const handleDeleteAll = async () => {
        if (!confirm("Are you sure you want to delete ALL feedbacks? This cannot be undone.")) return;

        try {
            const res = await deletFeedback();
            toast.success(res.message);
            fetchFeedbacks();
        } catch (error) {
            console.error("Error deleting all feedbacks:", error);
            toast.error("Failed to delete all feedbacks");
        }
    };

    const getSeverityColor = (severity) => {
        switch (severity) {
            case 'Critical': return 'danger';
            case 'High': return 'warning';
            case 'Medium': return 'primary';
            case 'Low': return 'success';
            default: return 'default';
        }
    };

    const RefreshIcon = () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M3 21v-5h5"/></svg>
    );

    const TrashIcon = () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>
    );

    return (
        <div className="min-h-screen bg-[#0a0a0a] text-white selection:bg-purple-500/30">
            <div className="h-16">
                <Navbarcomponent />
            </div>
            
            <main className="mx-auto w-[94%] lg:w-[85%] xl:w-[75%] py-12">
                <motion.div 
                    initial={{ opacity: 0, y: -20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-16"
                >
                    <div>
                        <h1 className="text-4xl font-extrabold tracking-tight bg-gradient-to-r from-purple-400 to-purple-600 bg-clip-text text-transparent">
                            Feedback Dashboard
                        </h1>
                        <p className="text-zinc-500 mt-2 text-lg">Manage and review user-submitted reports and requests.</p>
                    </div>
                    <div className="flex items-center gap-4">
                        <Button 
                            onPress={fetchFeedbacks}
                            isIconOnly
                            variant="flat"
                            className="bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white transition-colors h-12 w-12"
                        >
                            <RefreshIcon />
                        </Button>
                        <Button 
                            color="danger" 
                            variant="flat" 
                            startContent={<TrashIcon />}
                            onClick={handleDeleteAll}
                            className="font-medium px-8 h-12"
                        >
                            Clear All
                        </Button>
                    </div>
                </motion.div>

                {/* Stats Grid */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-16">
                    {[
                        { label: 'Total Reports', value: stats.total, color: 'purple' },
                        { label: 'Critical Issues', value: stats.critical, color: 'red' },
                        { label: 'High Priority', value: stats.high, color: 'orange' },
                        { label: 'Bug Reports', value: stats.bug, color: 'blue' },
                    ].map((stat, i) => (
                        <motion.div
                            key={stat.label}
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: i * 0.1 }}
                        >
                            <Card className="bg-zinc-900/50 border border-zinc-800/50 backdrop-blur-sm hover:border-zinc-700/50 transition-colors">
                                <CardBody className="py-6 px-6">
                                    <p className="text-zinc-500 text-xs font-semibold uppercase tracking-wider">{stat.label}</p>
                                    <p className={`text-3xl font-bold mt-2 text-${stat.color}-500`}>{stat.value}</p>
                                </CardBody>
                            </Card>
                        </motion.div>
                    ))}
                </div>

                {loading ? (
                    <div className="flex flex-col items-center justify-center py-20 gap-4">
                        <div className="w-10 h-10 border-3 border-purple-500/20 border-t-purple-500 rounded-full animate-spin" />
                        <p className="text-zinc-500 font-medium">Loading submissions...</p>
                    </div>
                ) : feedbacks.length === 0 ? (
                    <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="text-center py-24 bg-zinc-900/30 rounded-3xl border border-dashed border-zinc-800"
                    >
                        <p className="text-zinc-500 text-xl font-medium">No feedback reports found.</p>
                        <p className="text-zinc-600 mt-2">Everything seems to be running smoothly.</p>
                    </motion.div>
                ) : (
                    <div className="grid gap-6">
                        <AnimatePresence mode="popLayout">
                            {feedbacks.map((item, index) => (
                                <motion.div
                                    key={item._id}
                                    layout
                                    initial={{ opacity: 0, scale: 0.95 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: 0.95 }}
                                    transition={{ duration: 0.2 }}
                                >
                                    <Card className="bg-zinc-900/40 border border-zinc-800/60 hover:border-purple-500/40 transition-all group overflow-hidden shadow-2xl">
                                        <div className="p-8">
                                            <div className="flex flex-col md:flex-row justify-between items-start gap-6 mb-8">
                                                <div className="flex flex-col gap-3">
                                                    <div className="flex flex-wrap items-center gap-4">
                                                        <h2 className="text-2xl font-bold text-zinc-100 group-hover:text-purple-400 transition-colors">
                                                            {item.title}
                                                        </h2>
                                                        <div className="flex gap-3">
                                                            <Chip 
                                                                size="md" 
                                                                variant="dot" 
                                                                className="border-zinc-800 bg-zinc-950 text-zinc-400"
                                                            >
                                                                {item.type}
                                                            </Chip>
                                                            <Chip 
                                                                size="md" 
                                                                variant="flat" 
                                                                color={getSeverityColor(item.severity)}
                                                                className="font-semibold"
                                                            >
                                                                {item.severity}
                                                            </Chip>
                                                        </div>
                                                    </div>
                                                    <p className="text-sm text-zinc-500 flex items-center gap-2">
                                                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-zinc-600"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                                                        {new Date(item.createdAt).toLocaleString()}
                                                    </p>
                                                </div>
                                                <Tooltip content="Delete submission" color="danger" closeDelay={0}>
                                                    <Button 
                                                        isIconOnly
                                                        color="danger" 
                                                        size="md" 
                                                        variant="light" 
                                                        onClick={() => handleDelete(item._id)}
                                                        className="opacity-0 group-hover:opacity-100 transition-all bg-danger/5 hover:bg-danger/20"
                                                    >
                                                        <TrashIcon />
                                                    </Button>
                                                </Tooltip>
                                            </div>
                                            <Divider className="bg-zinc-800/50 mb-8" />
                                            <div className="relative">
                                                <p className="text-zinc-400 whitespace-pre-wrap leading-relaxed text-lg">
                                                    {item.description}
                                                </p>
                                                <div className="absolute -left-8 top-0 bottom-0 w-1.5 bg-purple-500/0 group-hover:bg-purple-500/40 transition-all rounded-r-full" />
                                            </div>
                                        </div>
                                    </Card>
                                </motion.div>
                            ))}
                        </AnimatePresence>
                    </div>
                )}
            </main>
            
            <style jsx global>{`
                .text-purple-500 { color: #a855f7; }
                .text-red-500 { color: #ef4444; }
                .text-orange-500 { color: #f97316; }
                .text-blue-500 { color: #3b82f6; }
            `}</style>
        </div>
    );
}
