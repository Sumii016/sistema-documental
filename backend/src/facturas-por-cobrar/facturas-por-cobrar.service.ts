import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  DataSource,
  FindOptionsWhere,
  ILike,
  In,
  LessThanOrEqual,
  MoreThanOrEqual,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { AccesoService } from '../departamentos/acceso.service';
import { Departamento } from '../departamentos/departamento.entity';
import { Documento } from '../documentos/documentos.entity';
import { StorageService } from '../storage/storage.service';
import { TipoDocumento } from '../tipos-documento/tipo-documento.entity';
import { BuscarFacturasDto } from './dto/buscar-facturas.dto';
import { SubirFacturaDto } from './dto/subir-factura.dto';
import { FacturaPorCobrar } from './factura-por-cobrar.entity';
import { UsuarioSesion } from '../auth/sesion-usuario';
import { detectarTipo, escaparLike } from './archivos';

@Injectable()
export class FacturasPorCobrarService {
  constructor(
    @InjectRepository(FacturaPorCobrar)
    private readonly facturas: Repository<FacturaPorCobrar>,
    @InjectRepository(Documento)
    private readonly documentos: Repository<Documento>,
    @InjectRepository(TipoDocumento)
    private readonly tipos: Repository<TipoDocumento>,
    private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    private readonly acceso: AccesoService,
  ) {}

  async subir(
    archivo: Express.Multer.File | undefined,
    dto: SubirFacturaDto,
    usuario: UsuarioSesion,
  ): Promise<FacturaPorCobrar> {
    // 1. validar el archivo por su CONTENIDO, no por su nombre
    if (!archivo || archivo.size === 0) {
      throw new BadRequestException('Falta el archivo');
    }
    const tipo = detectarTipo(archivo.buffer);
    if (!tipo) {
      throw new BadRequestException('Solo se aceptan archivos PDF, PNG o JPEG');
    }

    // 2. regla entre 2 campos
    if (dto.fechaVencimiento < dto.fechaEmision) {
      throw new BadRequestException(
        'fechaVencimiento no puede ser anterior a fechaEmision',
      );
    }

    // 3. departamento y permiso. Va ANTES de buscar duplicados: quien no tiene
    //    permiso no debe poder averiguar si un numero de factura existe
    //    Si no se envia departamento, va a General (temporal, hasta el frontend).
    const departamento = dto.departamentoId
      ? await this.dataSource
          .getRepository(Departamento)
          .findOneBy({ id: dto.departamentoId, activo: true })
      : await this.dataSource
          .getRepository(Departamento)
          .findOneBy({ nombre: 'General' });
    if (!departamento) {
      throw new NotFoundException('No encontrado');
    }
    // es de ese departamento y su jefe le permite subir? (404 / 403)
    await this.acceso.exigir(usuario, departamento.id, 'subir');

    // 3b.duplicados
    if (await this.facturas.existsBy({ numeroFactura: dto.numeroFactura })) {
      throw new ConflictException(`La factura ${dto.numeroFactura} ya existe`);
    }
    const sha256 = createHash('sha256').update(archivo.buffer).digest('hex');
    if (await this.documentos.existsBy({ sha256 })) {
      throw new ConflictException('Este archivo ya fue subido');
    }

    // 4.tipo de documento FAC
    const tipoFac = await this.tipos.findOneBy({ codigo: 'FAC', activo: true });
    if (!tipoFac) {
      throw new InternalServerErrorException(
        'Falta configurar el tipo de documento FAC',
      );
    }

    // 5.Ids y ubicacion del archivo: FAC/2026/10/<uuid>.pdf
    const documentoId = randomUUID();
    const facturaId = randomUUID();
    const hoy = new Date();
    const mes = String(hoy.getMonth() + 1).padStart(2, '0');
    const clave = `FAC/${hoy.getFullYear()}/${mes}/${documentoId}.${tipo.ext}`;

    // 6.todo o nada
    try {
      await this.dataSource.transaction(async (tx) => {
        await tx.insert(Documento, {
          id: documentoId,
          tipoDocumentoId: tipoFac.id,
          objectKey: clave,
          nombreOriginal: archivo.originalname.slice(0, 255),
          mimeType: tipo.mime,
          tamanoBytes: archivo.size,
          sha256,
          subidoPor: usuario.correo,
          departamentoId: departamento.id,
          estadoLectura: 'NO_APLICA', // los datos los escribio la persona
        });
        const datos = { ...dto };
        delete datos.departamentoId; // va en el documento, no en la factura
        await tx.insert(FacturaPorCobrar, {
          ...datos,
          id: facturaId,
          documentoId,
          creadoPor: usuario.correo,
        });
        await this.storage.subir(clave, archivo.buffer, tipo.mime);
      });
    } catch (error) {
      //23505 = violacion de UNIQUE (dos personas subiendo lo mismo al mismo timpo)
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '23505'
      ) {
        throw new ConflictException('La factura o el archivo ya existen');
      }
      throw error;
    }

    return this.obtener(facturaId);
  }

  async obtener(id: string): Promise<FacturaPorCobrar> {
    const factura = await this.facturas.findOneBy({ id });
    if (!factura) {
      throw new NotFoundException(`No existe la factura ${id}`);
    }
    return factura;
  }

  /** Para la ruta GET :id: revisa que pueda verla */
  async obtenerConAcceso(id: string, usuario: UsuarioSesion): Promise<FacturaPorCobrar> {
    await this.verificarAcceso(id, usuario, 'ver');
    return this.obtener(id);
  }

  async buscar(filtros: BuscarFacturasDto, usuario: UsuarioSesion) {
    const { numero, cliente, vendedor, desde, hasta, pagina, porPagina } =
      filtros;

    if (desde && hasta && hasta < desde) {
      throw new BadRequestException('hasta no puede ser anterior a desde');
    }

    // Solo las facturas de MIS departamentos (ADMIN: null = todas)
    const visibles = await this.acceso.departamentosVisibles(usuario);
    if (visibles !== null && visibles.length === 0) {
      return { datos: [], total: 0, pagina, porPagina, totalPaginas: 0 };
    }

    const where: FindOptionsWhere<FacturaPorCobrar> = {};
    if (visibles !== null) {
      where.documento = { departamentoId: In(visibles) };
    }
    if (numero) where.numeroFactura = ILike(`${escaparLike(numero)}%`);
    if (cliente) where.clienteNombre = ILike(`%${escaparLike(cliente)}%`);
    if (vendedor) where.vendedor = ILike(`%${escaparLike(vendedor)}%`);
    if (desde && hasta) where.fechaEmision = Between(desde, hasta);
    else if (desde) where.fechaEmision = MoreThanOrEqual(desde);
    else if (hasta) where.fechaEmision = LessThanOrEqual(hasta);

    const [datos, total] = await this.facturas.findAndCount({
      where,
      order: { fechaEmision: 'DESC', numeroFactura: 'ASC' },
      skip: (pagina - 1) * porPagina,
      take: porPagina,
    });

    return {
      datos,
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }

  // devuelve el archivo original, sin modificar, si el usuario tiene el permiso
  async archivo(
    id: string,
    usuario: UsuarioSesion,
    permiso: 'ver' | 'descargar',
  ): Promise<{ contenido: Buffer; tipo: string; nombre: string; numero: string }> {
    const factura = await this.verificarAcceso(id, usuario, permiso);
    const { objectKey, mimeType } = factura.documento;
    const extension = objectKey.split('.').pop() ?? 'pdf';
    const contenido = await this.storage.obtener(objectKey);
    return {
      contenido,
      tipo: mimeType,
      nombre: `factura-${factura.numeroFactura}.${extension}`,
      numero: factura.numeroFactura,
    };
  }

  /**
   * Busca la factura con su documento y revisa el permiso en SU departamento.
   * "No encontrado" es el mismo mensaje si no existe o si es de otro departamento:
   * asi no se puede adivinar que facturas existen.
   */
  private async verificarAcceso(
    id: string,
    usuario: UsuarioSesion,
    permiso: 'ver' | 'descargar',
  ): Promise<FacturaPorCobrar> {
    const factura = await this.facturas.findOne({
      where: { id },
      relations: { documento: true },
    });
    if (!factura || factura.documento.eliminadoEn) {
      throw new NotFoundException('No encontrado');
    }
    await this.acceso.exigir(usuario, factura.documento.departamentoId, permiso);
    return factura;
  }
}