import { Global, Module } from '@nestjs/common';
import { CONFIG, loadConfiguration } from './configuration';

@Global()
@Module({
  providers: [{ provide: CONFIG, useFactory: () => loadConfiguration() }],
  exports: [CONFIG],
})
export class AppConfigModule {}
