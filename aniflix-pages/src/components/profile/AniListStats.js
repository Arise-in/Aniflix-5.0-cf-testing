"use client";
import React, { useState } from 'react';

function AniListStats({ stats }) {
  const [activeSection, setActiveSection] = useState('genres');

  if (!stats) return null;

  const sections = {
    genres: {
      title: 'Top Genres',
      data: stats.genres?.slice(0, 10) || [],
      render: (item) => ({
        label: item.genre,
        count: item.count,
        score: item.meanScore,
      }),
    },
    studios: {
      title: 'Top Studios',
      data: stats.studios?.slice(0, 10) || [],
      render: (item) => ({
        label: item.studio?.name,
        count: item.count,
        score: item.meanScore,
      }),
    },
    formats: {
      title: 'By Format',
      data: stats.formats || [],
      render: (item) => ({
        label: formatLabel(item.format),
        count: item.count,
        score: item.meanScore,
      }),
    },
    statuses: {
      title: 'By Status',
      data: stats.statuses || [],
      render: (item) => ({
        label: formatStatus(item.status),
        count: item.count,
        score: item.meanScore,
      }),
    },
    releaseYears: {
      title: 'By Release Year',
      data: stats.releaseYears?.slice(0, 15) || [],
      render: (item) => ({
        label: item.releaseYear?.toString() || 'Unknown',
        count: item.count,
        score: item.meanScore,
      }),
    },
  };

  function formatLabel(format) {
    const labels = {
      TV: 'TV Series',
      TV_SHORT: 'TV Short',
      MOVIE: 'Movie',
      SPECIAL: 'Special',
      OVA: 'OVA',
      ONA: 'ONA',
      MUSIC: 'Music',
    };
    return labels[format] || format;
  }

  function formatStatus(status) {
    const labels = {
      CURRENT: 'Watching',
      COMPLETED: 'Completed',
      PAUSED: 'Paused',
      DROPPED: 'Dropped',
      PLANNING: 'Planning',
      REPEATING: 'Rewatching',
    };
    return labels[status] || status;
  }

  const currentSection = sections[activeSection];
  const maxCount = Math.max(...currentSection.data.map(item => currentSection.render(item).count), 1);

  return (
    <div className="bg-[#1a1a1a] rounded-xl p-6 mb-8">
      <div className="flex flex-wrap gap-2 mb-6">
        {Object.entries(sections).map(([key, section]) => (
          <button
            key={key}
            onClick={() => setActiveSection(key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              activeSection === key
                ? 'bg-blue-600 text-white'
                : 'bg-[#2a2a2a] text-gray-400 hover:text-white'
            }`}
          >
            {section.title}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {currentSection.data.length === 0 ? (
          <p className="text-gray-500 text-center py-4">No data available</p>
        ) : (
          currentSection.data.map((item, index) => {
            const rendered = currentSection.render(item);
            const percentage = (rendered.count / maxCount) * 100;
            
            return (
              <div key={index} className="relative">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm text-white font-medium">{rendered.label}</span>
                  <div className="flex items-center gap-3 text-xs text-gray-400">
                    <span>{rendered.count} entries</span>
                    {rendered.score > 0 && (
                      <span className="text-yellow-500">{rendered.score.toFixed(1)} avg</span>
                    )}
                  </div>
                </div>
                <div className="h-2 bg-[#2a2a2a] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-600 to-purple-600 rounded-full transition-all duration-500"
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default AniListStats;
