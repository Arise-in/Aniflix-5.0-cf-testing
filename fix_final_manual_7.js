const fs = require('fs');

let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');

const t_log = `          logRouteEvent(traceId, "warn", "Bellion info lookup returned no match", {
        titleVariants: titleVariants.slice(0, 4),
      });
    }`;

routeCode = routeCode.replace(t_log, "");
fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);
