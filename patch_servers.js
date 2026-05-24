const fs = require('fs');

const file = 'src/components/videoplayer/PlayerComponent.js';
let code = fs.readFileSync(file, 'utf8');

if (!code.includes('animetsuServers')) {
    code = code.replace(
        "const servers = getServers();",
        "const staticServers = getServers();\n    const [animetsuServers, setAnimetsuServers] = useState([]);\n    const servers = useMemo(() => animetsuServers.length > 0 ? animetsuServers : staticServers, [animetsuServers, staticServers]);"
    );

    code = code.replace(
        "const epNum = shouldUseRouteState && routeEpNum ? String(routeEpNum) : String(propEpNum || 1);",
        "const epNum = shouldUseRouteState && routeEpNum ? String(routeEpNum) : String(propEpNum || 1);\n    const { animetsuService, fetchWithAnimetsuFallback } = require('@/lib/animetsuService');\n    useEffect(() => {\n        if (!id || !epNum) return;\n        let active = true;\n        animetsuService.getServers(id, epNum, new AbortController().signal).then(res => {\n            if (active && res?.success && Array.isArray(res.data)) {\n                const mapped = res.data.map(s => ({\n                    name: s.id, \n                    alias: s.id, \n                    type: 'animetsu', \n                    language: 'english', \n                    priority: 10, \n                    mode: 'iframe', \n                    theme: '#ffffff',\n                    accentBg: 'rgba(255,255,255,0.1)',\n                    accentBorder: 'rgba(255,255,255,0.2)',\n                    accentText: '#ffffff',\n                }));\n                setAnimetsuServers(mapped);\n            }\n        }).catch(err => console.error('Failed to fetch animetsu servers', err));\n        return () => { active = false; };\n    }, [id, epNum]);"
    );
    fs.writeFileSync(file, code);
    console.log("Patched PlayerComponent.js");
} else {
    console.log("Already patched");
}
