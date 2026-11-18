import { Global, Module } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AccessService } from './access.service';
import { GovernanceService } from './governance.service';
import { AdminSelfController, AuditController, DepartmentsController, RolesController, StaffController } from './access.controllers';

/** Access control, governance (staff, roles, departments, grants) and the audit trail. */
@Global()
@Module({
  providers: [AccessService, AuditService, GovernanceService],
  controllers: [AdminSelfController, AuditController, StaffController, RolesController, DepartmentsController],
  exports: [AccessService, AuditService, GovernanceService],
})
export class AccessModule {}
