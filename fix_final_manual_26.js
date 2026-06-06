const fs = require('fs');

let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

const t_deps = `    }, [
        clearManualHindiServer,
        id,
        isExplicitNonHindiRoute
    ]);
    ]);
    ]);
    ]);
    ]);
        isRouteForCurrentAnime,
        manualHindiServer,
        routeTypeParam,
        routeServerHint,
        bundleEpisode,
        setPlayerMode,
    ]);`;

const r_deps = `    }, [
        clearManualHindiServer,
        id,
        isExplicitNonHindiRoute,
        isRouteForCurrentAnime,
        manualHindiServer,
        routeTypeParam,
        routeServerHint,
        bundleEpisode,
        setPlayerMode,
    ]);`;

playerCode = playerCode.replace(t_deps, r_deps);

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);
