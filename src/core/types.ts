import type { Map as MlMap } from 'maplibre-gl';
import type { NavClient } from '../nav/client';
import type { Hud } from '../ui/hud';
import type { Settings } from './settings';
import type { ToolRegistry } from './tools';
import type { Driver } from '../gps/driver';

export interface AppContext {
  map: MlMap;
  nav: NavClient;
  hud: Hud;
  settings: Settings;
  tools: ToolRegistry;
  driver: Driver;
}

export interface Plugin {
  id: string;
  name: string;
  setup(app: AppContext): void | Promise<void>;
}
