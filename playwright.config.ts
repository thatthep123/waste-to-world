import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir:'./tests',fullyParallel:false,workers:1,
  timeout:45000,
  use:{baseURL:'http://127.0.0.1:4176',channel:'chrome',launchOptions:{args:['--enable-webgl','--enable-unsafe-swiftshader','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']},reducedMotion:'reduce'},
  webServer:{command:'node tests/web-server.mjs',url:'http://127.0.0.1:4176',reuseExistingServer:false},
  projects:[
    {name:'desktop',use:{viewport:{width:1440,height:900}}},
    {name:'mobile-viewport',use:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}}
  ],
});
