// A Babylon scene without a screen, for the tests that place nodes (insect models, tracers).
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { Logger } from '@babylonjs/core/Misc/logger.js';

Logger.LogLevels = Logger.WarningLogLevel | Logger.ErrorLogLevel;
export const testScene = new Scene(new NullEngine());
