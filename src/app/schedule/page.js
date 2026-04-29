export const runtime = 'edge';

import Navbarcomponent from '@/components/navbar/Navbar';
import EstimatedSchedule from '@/components/home/EstimatedSchedule';
import SectionHeading from '@/components/home/SectionHeading';

export default async function SchedulePage() {
    return (
        <div>
            <Navbarcomponent />
            <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto px-4 xl:px-0 mt-8 pb-16">
                <SectionHeading title="Airing Schedule" />
                <div className="mt-6">
                    <EstimatedSchedule />
                </div>
            </div>
        </div>
    );
}
