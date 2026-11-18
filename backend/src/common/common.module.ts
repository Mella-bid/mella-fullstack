import { Global, Module } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './guards/roles.guard';

@Global()
@Module({ providers: [RolesGuard, Reflector], exports: [RolesGuard] })
export class CommonModule {}
