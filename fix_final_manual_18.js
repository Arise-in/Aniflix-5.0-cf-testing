const fs = require('fs');

let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

const t_deps = `        setAniflixServerName(null);
    }, [
        clearManualHindiServer,
        id,
        isExplicitNonHindiRoute,
    ]);`;

const r_deps = `        setAniflixServerName(null);
    }, [
        clearManualHindiServer,
        id,
        isExplicitNonHindiRoute
    ]);`;

playerCode = playerCode.replace(t_deps, r_deps);

const t_deps2 = `        id,
    ]);`;
const r_deps2 = `        id
    ]);`;
playerCode = playerCode.replace(t_deps2, r_deps2);

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);
