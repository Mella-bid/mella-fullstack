import { Global, Module } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppConfig, CONFIG } from '../config/configuration';
import { RolesGuard } from './guards/roles.guard';
import { IMAGE_STORAGE, ImageStorage } from './storage/image-storage';

@Global()
@Module({
  providers: [
    RolesGuard,
    Reflector,
    { provide: IMAGE_STORAGE, inject: [CONFIG], useFactory: (c: AppConfig) => new ImageStorage(c.uploadDir, c.cloudinaryUrl) },
  ],
  exports: [RolesGuard, IMAGE_STORAGE],
})
export class CommonModule {}
