const fs = require('fs');

let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');
const pTarget2 = `                    } else if (streamProvider === "desidub") {
                        type = "aniflix";

                    return {
                        name,
                        alias: found.server_alias || name,
                        type,
                        stream_provider: streamProvider,
                        theme: "#4CC9F0",
                    };
                }
            }
        }`;

const pReplacement2 = `                    } else if (streamProvider === "desidub") {
                        type = "aniflix";
                    }
                    return {
                        name,
                        alias: found.server_alias || name,
                        type,
                        stream_provider: streamProvider,
                        theme: "#4CC9F0",
                    };
                }
            }
        }`;

playerCode = playerCode.replace(pTarget2, pReplacement2);
fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);
