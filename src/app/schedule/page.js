import EstimatedSchedule from '@/components/home/EstimatedSchedule';
import SectionHeading from '@/components/home/SectionHeading';
import { Suspense } from 'react';

export default async function SchedulePage() {
    return (
        <Suspense fallback={null}>
            <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto px-4 xl:px-0 mt-8 pb-16">
                <SectionHeading title="Airing Schedule" />
                <div className="mt-6">
                    <EstimatedSchedule />
                </div>
            </div>
        </Suspense>
    );
}
