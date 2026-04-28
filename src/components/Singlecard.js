import React from 'react'
import Image from 'next/image'
import HindiBadge from '@/components/HindiBadge';
import { useIsHindiAnime } from '@/components/providers/HindiAvailabilityProvider';

function Singlecard({item}) {
  const isHindi = useIsHindiAnime(item);
  return (
    <div className={`relative w-[190px] h-[250px]`}>
      {isHindi && <HindiBadge className="top-2 right-2 text-[9px] px-2 py-1" />}
      <Image src={item.coverImage.extraLarge} alt={item.title?.romaji || item.title?.english || ''} width={250} height={400} className={`w-[190px] h-[250px]`}/>
    </div>
  )
}

export default Singlecard
