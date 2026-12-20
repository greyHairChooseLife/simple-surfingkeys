const path = require('path');
const package = require('../package.json');

const CopyWebpackPlugin = require('copy-webpack-plugin');
const FileManagerPlugin = require('filemanager-webpack-plugin');
const TerserPlugin = require('terser-webpack-plugin');

function modifyManifest(browser, mode, buffer) {
    var manifest = JSON.parse(buffer.toString());
    manifest.version = package.version;

    if (browser === "firefox") {
        manifest.permissions = manifest.permissions.filter((p) => p !== "scripting");
        manifest.permissions.push("<all_urls>");
        if (mode === "development") {
            manifest.browser_specific_settings = {
                gecko: {
                    id: "surfingkeys-personal@local"
                }
            };
        }
        manifest.chrome_url_overrides = {
            newtab: "pages/newtab.html"
        };
    } else {
        // chromium family
        manifest.manifest_version = 3;
        delete manifest.browser_specific_settings;
        delete manifest.content_security_policy;
        manifest.action = manifest.browser_action;
        delete manifest.browser_action;
        manifest.background = {
            "service_worker": "background.js"
        };
        manifest.host_permissions = [
            "<all_urls>"
        ];
        manifest.web_accessible_resources = [
            {
                "extension_ids": ["*"],
                "resources": [
                    "pages/frontend.html"
                ],
                "matches": [
                    "<all_urls>"
                ]
            }
        ];
        manifest.key = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAq3A60UxbyTxuFm26nGJX476Z1pCcPmlCVPMP4WFgVKcrdgh4S4/33U+9fFKtcekOZ95vUFijguDefezd5ldO6fHk4HIxdKEZyDRtHMDt876o7X3/9CI4M5FmQJnGnUA0eQZJNff3WkcUcGS1ixOMBppPM9juuEFPQqM6mrr7po4whie36it31g+CHbY+ZgV6lUnDnYeTPu87IhtSSZctsN3z44KGBhp8smV6y5Im3HuJ0M66E2rSW9duGFwhIlhliy8EO6L/Dp20mUtjQpJntoOWNzF/quODvYp6gWNw8QyYazrXFokIrFCFHeV2XBBlrjp65RZmactnHXUX4HuAfwIDAQAB";
    }

    return JSON.stringify(manifest, null, 2);
}

module.exports = (env, argv) => {
    const mode = argv.mode;
    const browser = process.env.browser ? process.env.browser : 'chrome';
    let buildPath = path.resolve(__dirname, `../dist/${mode}/`);
    buildPath += "/" + browser;
    const entry = {
        background: `./src/background/${browser}.js`,
        content: `./src/content_scripts/${browser}.js`,
        'pages/frontend': `./src/content_scripts/ui/frontend.js`,
    };
    const copyPatterns = [
        { from: 'src/content_scripts/ui/frontend.html', to: 'pages' },
        { from: 'src/content_scripts/ui/newtab.html', to: 'pages' },
        { from: 'src/content_scripts/ui/frontend.css', to: 'pages' },
        { from: 'src/icons', to: 'icons' },
        { from: 'src/content_scripts/content.css', to: 'content.css' },
        {
            from: "src/manifest.json",
            to: ".",
            transform (content, path) {
                return modifyManifest(browser, mode, content);
            }
        }
    ];

    const plugins = [
        new CopyWebpackPlugin({
            patterns: copyPatterns
        })
    ];

    if (mode === "production") {
        plugins.push(new FileManagerPlugin({
            events: {
                onEnd: {
                    archive: [
                        {
                            source: buildPath,
                            destination: `${buildPath}/sk.zip`
                        },
                    ],
                },
            },
        }));
    }

    return {
        devtool: false,
        output: {
            path: buildPath,
            filename: '[name].js',
        },
        resolve: {
            extensions: ['.js'],
        },
        module: {
            rules: [
                {
                    test: /\.css$/,
                    use: [
                        'style-loader',
                        'css-loader'
                    ]
                }
            ],
        },
        target: 'web',
        entry,
        optimization: {
            minimizer: [new TerserPlugin({
                extractComments: false,
            })],
        },
        plugins
    };
};
