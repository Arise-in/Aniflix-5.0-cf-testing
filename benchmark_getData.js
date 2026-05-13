import { performance } from 'perf_hooks';

// Mock dependencies
global.process.env.API_ZORO = "http://localhost:9999/api1";
global.process.env.ZORO_URI = "http://localhost:9999/api2";

jest = { mock: () => {} }; // Mock jest for simplicity if needed

// We will write a simple mock server and benchmark script
