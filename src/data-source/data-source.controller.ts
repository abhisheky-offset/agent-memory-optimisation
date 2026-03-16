import {
  Controller,
  Post,
  Param,
  ParseUUIDPipe,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiConsumes, ApiBody, ApiParam } from '@nestjs/swagger';
import { DocumentIngestionService } from './document-ingestion.service';
import { CodeIngestionService } from './code-ingestion.service';
import { SpreadsheetIngestionService } from './spreadsheet-ingestion.service';
import { ImageIngestionService } from './image-ingestion.service';
import { ResponseUtil } from '../common/interfaces/api-response.interface';

const FILE_UPLOAD_SCHEMA = {
  type: 'object' as const,
  properties: { file: { type: 'string' as const, format: 'binary' as const } },
};

@ApiTags('Data Sources')
@Controller('conversations/:conversationId/ingest')
export class DataSourceController {
  constructor(
    private readonly documentIngestion: DocumentIngestionService,
    private readonly codeIngestion: CodeIngestionService,
    private readonly spreadsheetIngestion: SpreadsheetIngestionService,
    private readonly imageIngestion: ImageIngestionService,
  ) {}

  @Post('document')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Ingest a document (PDF, DOCX, TXT, MD) into conversation memory' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  @ApiBody({ schema: FILE_UPLOAD_SCHEMA })
  async ingestDocument(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('File is required');
    const result = await this.documentIngestion.ingest(
      conversationId,
      file.buffer,
      file.originalname,
    );
    return ResponseUtil.success(result, 'Document ingested successfully');
  }

  @Post('code')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Ingest source code with language-aware chunking' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  @ApiBody({ schema: FILE_UPLOAD_SCHEMA })
  async ingestCode(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('File is required');
    const result = await this.codeIngestion.ingest(
      conversationId,
      file.buffer,
      file.originalname,
    );
    return ResponseUtil.success(result, 'Code ingested successfully');
  }

  @Post('spreadsheet')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Ingest a spreadsheet (CSV, XLSX) as markdown tables' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  @ApiBody({ schema: FILE_UPLOAD_SCHEMA })
  async ingestSpreadsheet(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('File is required');
    const result = await this.spreadsheetIngestion.ingest(
      conversationId,
      file.buffer,
      file.originalname,
    );
    return ResponseUtil.success(result, 'Spreadsheet ingested successfully');
  }

  @Post('image')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Ingest an image via multimodal LLM description' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  @ApiBody({ schema: FILE_UPLOAD_SCHEMA })
  async ingestImage(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('File is required');
    const result = await this.imageIngestion.ingest(
      conversationId,
      file.buffer,
      file.originalname,
    );
    return ResponseUtil.success(result, 'Image ingested successfully');
  }

  @Post('image/ocr')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Extract text from an image using OCR via vision model' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  @ApiBody({ schema: FILE_UPLOAD_SCHEMA })
  async ingestImageOcr(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('File is required');
    const result = await this.imageIngestion.ingestOcr(
      conversationId,
      file.buffer,
      file.originalname,
    );
    return ResponseUtil.success(result, 'Image OCR text extracted and ingested successfully');
  }

  @Post('image/full')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Extract text (OCR) and describe visual content from an image' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  @ApiBody({ schema: FILE_UPLOAD_SCHEMA })
  async ingestImageFull(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('File is required');
    const result = await this.imageIngestion.ingestFull(
      conversationId,
      file.buffer,
      file.originalname,
    );
    return ResponseUtil.success(result, 'Image fully analyzed and ingested successfully');
  }

  @Post('auto')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Auto-detect file type and ingest accordingly' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  @ApiBody({ schema: FILE_UPLOAD_SCHEMA })
  async ingestAuto(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('File is required');

    const ext = file.originalname.split('.').pop()?.toLowerCase() || '';
    const docExts = ['pdf', 'docx', 'txt', 'md', 'markdown'];
    const codeExts = ['js', 'jsx', 'mjs', 'ts', 'tsx', 'py', 'java', 'go', 'rs', 'c', 'cpp', 'h', 'hpp', 'rb', 'php', 'swift', 'kt'];
    const sheetExts = ['csv', 'xlsx', 'xls'];
    const imageExts = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'];

    let result;
    if (docExts.includes(ext)) {
      result = await this.documentIngestion.ingest(conversationId, file.buffer, file.originalname);
    } else if (codeExts.includes(ext)) {
      result = await this.codeIngestion.ingest(conversationId, file.buffer, file.originalname);
    } else if (sheetExts.includes(ext)) {
      result = await this.spreadsheetIngestion.ingest(conversationId, file.buffer, file.originalname);
    } else if (imageExts.includes(ext)) {
      result = await this.imageIngestion.ingest(conversationId, file.buffer, file.originalname);
    } else {
      throw new BadRequestException(
        `Unsupported file type: .${ext}. Supported: documents, code, spreadsheets, images`,
      );
    }

    return ResponseUtil.success(result, 'File ingested successfully');
  }
}
