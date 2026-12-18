import { 
    BadRequestException,
    ConflictException, 
    ForbiddenException,
    Injectable, 
    NotFoundException 
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { UsuarioSesion } from '../auth/sesion-usuario';
import { esDuplicado, UQ_DOCUMENTO_ARCHIVO } from '../comun/errores-bd';
import { AccesoService } from '../departamentos/acceso.service';
import { Departamento } from '../departamentos/departamento.entity';
import { Carpeta } from './carpeta.entity';
import { CrearCarpetaDto } from './dto/carpeta.dto';

const NOMBRE_REPETIDO = 'Ya existe una carpeta con ese nombre en ese lugar';

/** dias que una carpeta se puede restaurar desde la papelera (luego se oculta, NO se borra) */
const diasPapelera = () => Math.max(1, Number(process.env.PAPELERA_DIAS) || 30);

export interface Tramo {
    id: string;
    nombre: string;
}

@Injectable()
export class CarpetasService{ 
    constructor(
        @InjectRepository(Carpeta)
        private readonly carpetas: Repository<Carpeta>,
        @InjectRepository(Departamento)
        private readonly departamentos: Repository<Departamento>,
        private readonly dataSource: DataSource,
        private readonly acceso: AccesoService,
    ) {}

    /** Lo que se ve al abrir una carpeta (o la raiz del departamento) */
    async contenido(departamentoId: string, carpetaId: string | undefined, usuario: UsuarioSesion) {
        await this.acceso.exigir(usuario, departamentoId, 'ver');
        const departamento = await this.departamentos.findOneBy({ id: departamentoId });
        if (!departamento) throw new  NotFoundException('No encontrado');

        let carpeta: Carpeta | null = null;
        if (carpetaId) {
            carpeta = await this.buscarActiva(carpetaId);
            if (carpeta.departamentoId !== departamentoId) throw new NotFoundException('No encontrado');
        }

        const subcarpetas = await this.carpetas.find({
            where: {
                departamentoId,
                padreId: carpeta ? carpeta.id : IsNull(),
                eliminadoEn: IsNull(),
            },
            select: { id: true, nombre: true, creadoEn: true },
            order: { nombre: 'ASC' },
        });

        return {
            departamento: { id: departamento.id, nombre: departamento.nombre },
            carpeta: carpeta ? { id: carpeta.id, nombre: carpeta.nombre } : null,
            ruta: carpeta ? await this.ruta(carpeta.id) : [],
            carpetas: subcarpetas,
            // en B5 aqui se agregan los documentos de la carpeta 
        };
    }

    async crear(dto: CrearCarpetaDto, usuario: UsuarioSesion): Promise<Carpeta> {
        await this.acceso.exigir(usuario, dto.departamentoId, 'crearCarpetas');
        if (dto.padreId) {
            const padre = await this.buscarActiva(dto.padreId);
            if (padre.departamentoId !== dto.departamentoId) throw new NotFoundException('No encontrado');
        }
        try {
            return await this.carpetas.save(
                this.carpetas.create({
                    departamentoId: dto.departamentoId,
                    padreId: dto.padreId ?? null,
                    nombre: dto.nombre,
                    creadoPor: usuario.id,
                }),
            );
        } catch (e) {
            if (esDuplicado(e)) throw new ConflictException(NOMBRE_REPETIDO);
            throw e;
        }
    }

    async renombrar(id: string, nombre: string, usuario: UsuarioSesion): Promise<{ carpeta: Carpeta;
        anterior: string }> {
            const carpeta = await this.buscarActiva(id);
            await this.acceso.exigir(usuario, carpeta.departamentoId, 'administrar');
            await this.acceso.exigirNoHistorico(carpeta.departamentoId);
            const anterior = carpeta.nombre;
            carpeta.nombre = nombre;
            try {
                return { carpeta: await this.carpetas.save(carpeta), anterior };
            } catch (e) {
                if (esDuplicado(e)) throw new ConflictException(NOMBRE_REPETIDO);
                throw e;
            }
        }

        /**
         * Mover una carpeta, con TODO lo que tiene adentro (subcarpetas y documentos, también los de la papelera):
         *  - a otra carpeta o a la raíz del MISMO departamento: el jefe o ADMIN
         *  - a OTRO departamento: solo ADMIN
         * Al cambiar la carpeta de departamento, la base de datos cambia en cascada (ON UPDATE CASCADE)
         * el departamento de sus subcarpetas y documentos: así nunca quedan mezclados.
         */
        async mover(id: string, padreId: string | null, departamentoId: string | undefined, usuario: UsuarioSesion) {
            const carpeta = await this.buscarActiva(id);
            await this.acceso.exigir(usuario, carpeta.departamentoId, 'administrar');

            const deptoDestino = departamentoId ?? carpeta.departamentoId;
            const cambiaDepartamento = deptoDestino !== carpeta.departamentoId;
            // ni sacar carpetas del histórico ni meter carpetas de otros departamentos
            await this.acceso.exigirNoHistorico(carpeta.departamentoId, deptoDestino);
            if (cambiaDepartamento) {
                if (usuario.rol !== 'ADMIN') {
                    throw new ForbiddenException('Solo un administrador mueve carpetas a otro departamento');
                }
                if (!(await this.departamentos.findOneBy({ id: deptoDestino, activo: true }))) {
                    throw new NotFoundException('No encontrado');
                }
            } else if ((carpeta.padreId ?? null) === padreId) {
                throw new BadRequestException('La carpeta ya está ahí');
            }

            let destino: Carpeta | null = null;
            if (padreId) {
                destino = await this.buscarActiva(padreId); // 404 si no existe o está en la papelera
                if (destino.departamentoId !== deptoDestino) throw new NotFoundException('No encontrado');

                // ¿el destino está DENTRO de la carpeta? (ella misma o una de sus subcarpetas)
                const dentro: unknown[] = await this.dataSource.query(
                    `WITH RECURSIVE arriba AS (
                       SELECT id, padre_id FROM carpetas WHERE id = $1
                       UNION ALL
                       SELECT c.id, c.padre_id FROM carpetas c JOIN arriba a ON c.id = a.padre_id
                     )
                     SELECT 1 FROM arriba WHERE id = $2`,
                    [destino.id, carpeta.id],
                );
                if (dentro.length > 0) {
                    throw new BadRequestException('No se puede mover una carpeta dentro de sí misma');
                }
            }

            // Todo lo que va con ella (también lo que está en la papelera, para que se pueda restaurar)
            const [cuenta] = (await this.dataSource.query(
                `WITH RECURSIVE arbol AS (
                   SELECT id FROM carpetas WHERE id = $1
                   UNION ALL
                   SELECT c.id FROM carpetas c JOIN arbol a ON c.padre_id = a.id
                 )
                 SELECT (SELECT count(*) FROM arbol)::int AS carpetas,
                        (SELECT count(*) FROM documentos d
                          WHERE d.carpeta_id IN (SELECT id FROM arbol) AND d.eliminado_en IS NULL)::int AS documentos,
                        (SELECT count(*) FROM documentos d
                          WHERE d.carpeta_id IN (SELECT id FROM arbol) AND d.eliminado_en IS NULL
                            AND EXISTS (SELECT 1 FROM documentos o
                                         WHERE o.departamento_id = $2 AND o.sha256 = d.sha256
                                           AND o.eliminado_en IS NULL))::int AS repetidos,
                        ARRAY(SELECT DISTINCT t.nombre FROM documentos d
                                JOIN tipos_documento t ON t.id = d.tipo_documento_id
                               WHERE d.carpeta_id IN (SELECT id FROM arbol) AND t.codigo <> 'OTR'
                                 AND NOT EXISTS (SELECT 1 FROM departamento_tipos dt
                                                  WHERE dt.departamento_id = $2
                                                    AND dt.tipo_documento_id = t.id)) AS sin_asignar`,
                [carpeta.id, deptoDestino],
            )) as { carpetas: number; documentos: number; repetidos: number; sin_asignar: string[] }[];

            // el mismo archivo no puede estar dos veces en un departamento
            if (cambiaDepartamento && cuenta.repetidos > 0) {
                throw new ConflictException(
                    `${cuenta.repetidos} archivo(s) de esta carpeta ya están en el departamento destino`,
                );
            }

            const origen = carpeta.padreId ? await this.carpetas.findOneBy({ id: carpeta.padreId }) : null;
            try {
                // un solo UPDATE: la base de datos arrastra subcarpetas y documentos (ON UPDATE CASCADE)
                await this.carpetas.update({ id }, { padreId, departamentoId: deptoDestino });
            } catch (e) {
                if (esDuplicado(e, UQ_DOCUMENTO_ARCHIVO)) {
                    throw new ConflictException('Un archivo de esta carpeta ya está en el departamento destino');
                }
                if (esDuplicado(e)) throw new ConflictException(`${NOMBRE_REPETIDO} (en el destino)`);
                throw e;
            }
            return {
                carpeta: { ...carpeta, padreId, departamentoId: deptoDestino },
                de: origen?.nombre ?? '(raíz)',
                a: destino?.nombre ?? '(raíz)',
                deDepartamento: carpeta.departamentoId,
                aDepartamento: deptoDestino,
                carpetas: cuenta.carpetas,
                documentos: cuenta.documentos,
                // submódulos que el departamento destino no tiene: su gente no verá esos documentos hasta asignarlos
                submodulosSinAsignar: cambiaDepartamento ? cuenta.sin_asignar : [],
            };
        }

        /** 
         * manda a la papelera la carpeta, sus subcarpetas y sus documentos
         * todos con la misma fecha: asi se sabe que restaurar juntos
         */

        async eliminar(id: string, usuario: UsuarioSesion) {
            const carpeta = await this.buscarActiva(id);
            await this.acceso.exigir(usuario, carpeta.departamentoId, 'administrar');
            await this.acceso.exigirNoHistorico(carpeta.departamentoId);
            const ahora = new Date();

            return this.dataSource.transaction(async (tx) => {
                //consulta recursiva: la carpeta y todas las que estan debajo (sin las ya borradas)
                const filas: { id: string }[] = await tx.query(
                    `WITH RECURSIVE arbol AS (
                        SELECT id FROM carpetas WHERE id = $1
                        UNION ALL
                        SELECT c.id FROM carpetas c JOIN arbol a ON c.padre_id = a.id
                        WHERE c.eliminado_en IS NULL
                    )
                    SELECT id FROM arbol`,
                    [carpeta.id],
                );
                const ids = filas.map((f) => f.id);

                await tx.query(
                    `UPDATE carpetas SET eliminado_en = $2, eliminado_por = $3 WHERE id = ANY($1::uuid[])`,
                    [ids, ahora, usuario.id],
                );
                const [, documentos] = (await tx.query(
                    `UPDATE documentos SET eliminado_en = $2, eliminado_por = $3
                        WHERE carpeta_id = ANY($1::uuid[]) AND eliminado_en IS NULL`,
                        [ids, ahora, usuario.id],
                )) as [unknown, number];

                return { carpeta, carpetas: ids.length, documentos };
            });
        }

        /** papelera: solo la carpeta "de arriba" de cada borrado (lo de adentro va con ella) */
        async papelera(departamentoId?: string) {
            const filas: {
                id: string;
                nombre: string;
                departamento_id: string;
                departamento: string;
                eliminado_en: Date;
                eliminado_por: string | null;
            } [] = await this.dataSource.query(
                `SELECT c.id, c.nombre, c.departamento_id, d.nombre AS departamento,
                        c.eliminado_en, u.nombre AS eliminado_por
                    FROM carpetas c
                    JOIN departamentos d ON d.id = c.departamento_id
                    LEFT JOIN usuarios u ON u.id = c.eliminado_por
                    LEFT JOIN carpetas p ON p.id = c.padre_id
                WHERE c.eliminado_en IS NOT NULL
                    AND (p.id IS NULL OR p.eliminado_en IS DISTINCT FROM c.eliminado_en)
                    AND ($1::uuid IS NULL OR c.departamento_id = $1)
                    AND c.eliminado_en >= now() - make_interval(days => $2)
                ORDER BY c.eliminado_en DESC
                LIMIT 100`,
            [departamentoId ?? null, diasPapelera()],
        );
        return filas.map((f) => ({ 
            id: f.id,
            nombre: f.nombre,
            departamentoId: f.departamento_id,
            departamento: f.departamento,
            eliminadoEn: f.eliminado_en,
            eliminadoPor: f.eliminado_por,
        }));
        }

    /** restaura la carpeta con todo lo que se borro junto con ella (solo admin) */
    async restaurar(id: string) {
    const carpeta = await this.carpetas.findOneBy({ id });
    if (!carpeta || !carpeta.eliminadoEn) throw new NotFoundException('No está en la papelera');
    const limite = Date.now() - diasPapelera() * 24 * 60 * 60 * 1000;
    if (carpeta.eliminadoEn.getTime() < limite) {
      throw new NotFoundException(`Ya pasaron ${diasPapelera()} días en la papelera: no se puede restaurar`);
    }
 
    if (carpeta.padreId) {
      const padre = await this.carpetas.findOneBy({ id: carpeta.padreId });
      if (padre?.eliminadoEn) {
        throw new ConflictException('Primero restaure la carpeta de arriba');
        }
    }

    try {
      return await this.dataSource.transaction(async (tx) => {
        const filas: { id: string }[] = await tx.query(
          `WITH RECURSIVE arbol AS (
             SELECT id FROM carpetas WHERE id = $1
             UNION ALL
             SELECT c.id FROM carpetas c JOIN arbol a ON c.padre_id = a.id
              WHERE c.eliminado_en = $2
           )
           SELECT id FROM arbol`,
          [carpeta.id, carpeta.eliminadoEn],
        );
        const ids = filas.map((f) => f.id);
        await tx.query(
          `UPDATE carpetas SET eliminado_en = NULL, eliminado_por = NULL WHERE id = ANY($1::uuid[])`,
          [ids],
        );
        const [, documentos] = (await tx.query(
          `UPDATE documentos SET eliminado_en = NULL, eliminado_por = NULL
            WHERE carpeta_id = ANY($1::uuid[]) AND eliminado_en = $2`,
          [ids, carpeta.eliminadoEn],
        )) as [unknown, number];
        return { carpeta, carpetas: ids.length, documentos };
      });
    } catch (e) {
      if (esDuplicado(e, UQ_DOCUMENTO_ARCHIVO)) {
        throw new ConflictException('Un archivo de esta carpeta ya está en el departamento: lo volvieron a subir');
      }
      if (esDuplicado(e)) {
        throw new ConflictException(`${NOMBRE_REPETIDO}. Renombre la otra antes de restaurar.`);
      }
      throw e;
    }
  }
 
  // ---------- Ayudantes ----------
 
  async buscarActiva(id: string): Promise<Carpeta> {
    const carpeta = await this.carpetas.findOneBy({ id, eliminadoEn: IsNull() });
    if (!carpeta) throw new NotFoundException('No encontrado');
    return carpeta;
  }
 
  /** migas de pan: de la raiz hasta esta carpeta (consulta recursiva hacia arriba) */
  async ruta(carpetaId: string): Promise<Tramo[]> {
    return this.dataSource.query(
      `WITH RECURSIVE arriba AS (
         SELECT id, padre_id, nombre, 0 AS nivel FROM carpetas WHERE id = $1
         UNION ALL
         SELECT c.id, c.padre_id, c.nombre, a.nivel + 1
           FROM carpetas c JOIN arriba a ON c.id = a.padre_id
       )
       SELECT id, nombre FROM arriba ORDER BY nivel DESC`,
      [carpetaId],
    );
  }
}