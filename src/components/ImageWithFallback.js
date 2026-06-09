"use client";
import React, { useState, useEffect } from 'react';
import Image from 'next/image';

const FALLBACK_IMAGES = [
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21459-RoPwgrZ32gM3.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1535-lawCwhzhi96X.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx113415-bbBWj4pEFseh.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx20958-HuFJyr54Mmir.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-C6FPmWm59CyP.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101922-PEn1CTc93blC.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21087-UV2tu6exrfXz.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx11061-NpIIobuPNkih.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx20605-8dLsySB26gRo.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx127230-FlochcFsyoF4.png',
];

const ImageWithFallback = ({ src, fallbackSrc, alt, className, width, height, fill, sizes, style, ...props }) => {
    const [imgSrc, setImgSrc] = useState(src);
    const [hasError, setHasError] = useState(false);

    useEffect(() => {
        setImgSrc(src);
        setHasError(false);
    }, [src]);

    const handleError = () => {
        if (!hasError) {
            const rand = typeof crypto !== 'undefined' && crypto.getRandomValues
                ? crypto.getRandomValues(new Uint32Array(1))[0] / (0xffffffff + 1)
                : (Date.now() % 1000) / 1000;
            const randomFallback = FALLBACK_IMAGES[Math.floor(rand * FALLBACK_IMAGES.length)];
            setImgSrc(fallbackSrc || randomFallback);
            setHasError(true);
        }
    };

    const resolvedSrc = imgSrc || fallbackSrc || FALLBACK_IMAGES[0];

    if (fill) {
        return (
            <Image
                src={resolvedSrc}
                alt={alt || ''}
                fill
                sizes={sizes || '100vw'}
                className={className}
                style={style}
                onError={handleError}
                unoptimized={hasError}
            />
        );
    }

    return (
        <Image
            src={resolvedSrc}
            alt={alt || ''}
            width={width || 300}
            height={height || 400}
            className={className}
            style={style}
            sizes={sizes}
            onError={handleError}
            unoptimized={hasError}
        />
    );
};

export default ImageWithFallback;
