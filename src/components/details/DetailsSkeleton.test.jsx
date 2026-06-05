import { test } from 'node:test';
import assert from 'node:assert';
import { OverviewSkeleton, EpisodeSectionSkeleton, RecommendationSkeleton } from './DetailsSkeleton.jsx';
import ReactDOMServer from 'react-dom/server';
import React from 'react';

test('OverviewSkeleton renders correctly', () => {
    const html = ReactDOMServer.renderToString(React.createElement(OverviewSkeleton));
    assert.ok(html.includes('grid-cols-[7fr_3fr]'));
});

test('EpisodeSectionSkeleton renders correctly', () => {
    const html = ReactDOMServer.renderToString(React.createElement(EpisodeSectionSkeleton));
    assert.ok(html.includes('aspect-video'));
});

test('RecommendationSkeleton renders correctly', () => {
    const html = ReactDOMServer.renderToString(React.createElement(RecommendationSkeleton));
    assert.ok(html.includes('aspect-[2/3]'));
});
