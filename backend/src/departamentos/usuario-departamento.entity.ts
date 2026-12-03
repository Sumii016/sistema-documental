import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Usuario } from '../usuarios/usuario.entity';
import { Departamento } from './departamento.entity';

// una fila por cada departamento de cada persona, con lo que su jefe le permite
@Entity('usuario_departamentos')
export class UsuarioDepartamento {
    // llave primaria compuesta: (usuario, departamento)
    @PrimaryColumn({ name: 'usuario_id', type: 'uuid' })
    usuarioId!: string;

    @PrimaryColumn({ name: 'departamento_id', type: 'uuid' })
    departamentoId!: string;

    @Column({ name: 'es_jefe', default: 'false' })
    esJefe!: boolean;

    @Column({ name: 'puede_subir', default: false })
    puedeSubir!: boolean;

    @Column({ name: 'puede_descargar', default: true })
    puedeDescargar!: boolean;

    @Column({ name: 'puede_crear_carpetas', default: false })
    puedeCrearCarpetas!: boolean;

    // revisa como el jefe: aprueba o rechaza documentos y permisos de edicion
    @Column({ name: 'puede_aprobar', default: false })
    puedeAprobar!: boolean;

    @CreateDateColumn({ name: 'asignado_en', type: 'timestamptz' })
    asignadoEn!: Date;

  // solo se cargan si se piden: relations: { departamento: true }
  @ManyToOne(() => Usuario)
  @JoinColumn({ name: 'usuario_id' })
  usuario?: Usuario;

  @ManyToOne(() => Departamento)
  @JoinColumn({ name: 'departamento_id' })
  departamento?: Departamento;
}