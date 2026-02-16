"use client"
import React,{useState,useEffect} from 'react'
import Episodesection from '@/components/Episodesection'
import AnimeDetailsTop from '@/components/details/AnimeDetailsTop'
import AnimeDetailsBottom from '@/components/details/AnimeDetailsBottom'
import Animecards from '@/components/CardComponent/Animecards'
import { firestoreService } from '@/lib/firestoreService'
import { useAuth } from '@/components/providers/AuthContext'

function DetailsContainer({data, id, session}) {
    const { user } = useAuth();
    const [list,setList] = useState(null);
    const [url, setUrl] = useState(null);

    useEffect(() => {
        const fetchlist = async()=>{
            if (user) {
              const listData = await firestoreService.getAnimeStatus(user.uid, id);
              setList(listData);
            }
        }
        fetchlist();
    }, [user, id]);

    const progress = list!==null ? list?.status==='COMPLETED' ? 0 : list?.progress : 0

  return (
    <>
      <div className='h-[500px] '>
        <AnimeDetailsTop data={data} list={list} session={session} setList={setList} url={url}/>
      </div>
      <AnimeDetailsBottom data={data} />
      <Episodesection data={data} id={id} setUrl={setUrl} progress={progress}/>
      {data?.recommendations?.nodes?.length > 0 && (
        <div className="recommendationglobal">
          <Animecards data={data.recommendations.nodes} cardid={"Recommendations"} />
        </div>
      )} 
    </>
  )
}

export default DetailsContainer
