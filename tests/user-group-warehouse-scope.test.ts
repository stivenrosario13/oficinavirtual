import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

describe('grupos de agencias para cualquier usuario',()=>{
  const admin=readFileSync('src/components/vite/AdminPanel.tsx','utf8');
  const workspace=readFileSync('src/components/vite/UsersPermissionsWorkspace.tsx','utf8');
  const database=readFileSync('api/RecoveredV495/Database.cs','utf8');

  it('muestra el selector al crear y editar cualquier cuenta',()=>{
    expect(admin).not.toContain('{newUser.role === "GROUP_ADMIN" && (');
    expect(admin).toContain('<section className="new-user-groups">');
    expect(admin).not.toContain('La selección manual de grupos está reservada para los supervisores.');
    expect(admin).toContain('groups:newUser.groups');
    expect(admin).toContain('groups:item.groups');
  });

  it('muestra Grupos asignados solo como pestaña superior y permite cero grupos',()=>{
    expect(workspace).toContain("['identity','permissions','groups']");
    expect(workspace).not.toContain("draft.role==='GROUP_ADMIN'?['groups']");
    expect(workspace).toContain('groups:user.groups');
    expect(workspace).toContain('puedes guardar el usuario sin asignarle ningún grupo');
    expect(workspace).not.toContain('access-identity-groups');
    expect(workspace).not.toContain('Seleccionar grupos (');
  });

  it('guarda y aplica las asignaciones fuera del rol supervisor',()=>{
    const assignments=database.slice(database.indexOf('private static async Task ReplaceAssignments'),database.indexOf('public async Task<AdminIdentity?> ChangeOwnPassword'));
    expect(assignments).not.toContain('role != "GROUP_ADMIN"');
    const agencyAssignments=readFileSync('api/RecoveredV495/UserAgencyAssignments.cs','utf8');
    expect(database).toContain('AgencySelectionScope("@user", "@groupSupervisor")');
    expect(agencyAssignments).toContain('NOT EXISTS(SELECT 1 FROM dbo.admin_user_groups assigned');
    expect(database).toContain('assigned.user_id=@user');
    expect(database).toContain('scoped.user_id=@user AND scoped.group_name=a.grupo');
  });
});

describe('bandeja de tickets asignados mediante alias históricos',()=>{
  const scoped=readFileSync('api/DatabaseSqlServerScoped.cs','utf8');
  const compiled=readFileSync('api/RecoveredV495/TicketAssigneeAliases.cs','utf8');

  it('reconoce id, correo, usuario corto y nombre del responsable actual',()=>{
    expect(scoped).toContain('LOWER(LTRIM(RTRIM(current_user.display_name)))');
    expect(compiled).toContain('LOWER(LTRIM(RTRIM(u.display_name)))');
    expect(compiled).toContain('matches.match_count=1');
  });
});
