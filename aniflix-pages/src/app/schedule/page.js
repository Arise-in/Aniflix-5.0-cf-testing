export const runtime = 'edge';

import Navbarcomponent from '@/components/navbar/Navbar';
import EstimatedSchedule from '@/components/home/EstimatedSchedule';
import SectionHeading from '@/components/home/SectionHeading';
import { GetMegaHomePageDataAnilist } from '@/lib/Anilistfunctions';

async function getScheduleData() {
    try {
        const data = await GetMegaHomePageDataAnilist();
        return data?.schedule || [];
    } catch {
        return [];
    }
}

export default async function SchedulePage() {
    const today = new Date();
    const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
    const adjustedToday = today.getDay() === 0 ? 6 : today.getDay() - 1;
    const todayName = DAYS[adjustedToday];

    const scheduleData = await getScheduleData();

    return (
        <div>
            <Navbarcomponent />
            <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto px-4 xl:px-0 mt-8 pb-16">
                <SectionHeading title="Airing Schedule" />
                <div className="mt-6">
                    <EstimatedSchedule
                        initialData={scheduleData}
                        initialActiveTab={todayName}
                    />
                </div>
            </div>
        </div>
    );
}
