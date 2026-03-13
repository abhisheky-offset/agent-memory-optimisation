import {
  Controller,
  Post,
  Body,
  UploadedFile,
  UseInterceptors,
  Query,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { DocumentParserService } from './document-parser.service';
import { StructureAnalyzerService } from './structure-analyzer.service';
import { ChunkingService } from './chunking.service';
import { KeywordExtractorService } from './keyword-extractor.service';
import { QuestionGeneratorService } from './question-generator.service';
import { ProcessDocumentQueryDto } from './dto/process-document.dto';
import { ResponseUtil } from '../common/interfaces/api-response.interface';

@ApiTags('Data Processing')
@Controller('data-processing')
export class DataProcessingController {
  constructor(
    private readonly parser: DocumentParserService,
    private readonly analyzer: StructureAnalyzerService,
    private readonly chunker: ChunkingService,
    private readonly keywordExtractor: KeywordExtractorService,
    private readonly questionGenerator: QuestionGeneratorService,
  ) {}

  @Post('parse')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Parse a document into structured content blocks' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  async parse(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('File is required');

    const parsed = await this.parser.parse(file.buffer, file.originalname);
    const analyzed = this.analyzer.analyze(parsed);

    return ResponseUtil.success(analyzed, 'Document parsed and analyzed successfully');
  }

  @Post('process')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Full processing pipeline: parse → analyze → chunk → extract metadata',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  async process(
    @UploadedFile() file: Express.Multer.File,
    @Query() query: ProcessDocumentQueryDto,
  ) {
    if (!file) throw new BadRequestException('File is required');

    // 1. Parse
    const parsed = await this.parser.parse(file.buffer, file.originalname);

    // 2. Analyze structure
    const analyzed = this.analyzer.analyze(parsed);

    // 3. Chunk
    const chunks = this.chunker.chunk(analyzed, {
      max_chunk_tokens: query.max_chunk_tokens,
      overlap_tokens: query.overlap_tokens,
    });

    // 4. Extract metadata (keywords + questions) in parallel
    const extractKeywords = query.extract_keywords !== false;
    const generateQuestions = query.generate_questions !== false;

    const chunkTexts = chunks.map((c) => c.content);

    const [keywordsResult, questionsResult] = await Promise.all([
      extractKeywords
        ? this.keywordExtractor.extractBatch(chunkTexts)
        : Promise.resolve(chunkTexts.map(() => [] as string[])),
      generateQuestions
        ? this.questionGenerator.generateBatch(chunkTexts)
        : Promise.resolve(chunkTexts.map(() => [] as string[])),
    ]);

    // 5. Combine results
    const enrichedChunks = chunks.map((chunk, i) => ({
      ...chunk,
      keywords: keywordsResult[i] || [],
      questions: questionsResult[i] || [],
    }));

    return ResponseUtil.success(
      {
        document: {
          file_name: analyzed.metadata.file_name,
          document_type: analyzed.metadata.document_type,
          word_count: analyzed.metadata.word_count,
          page_count: analyzed.metadata.page_count,
          block_count: analyzed.content_blocks.length,
        },
        chunks: enrichedChunks,
        summary: {
          total_chunks: enrichedChunks.length,
          total_keywords: enrichedChunks.reduce((sum, c) => sum + c.keywords.length, 0),
          total_questions: enrichedChunks.reduce((sum, c) => sum + c.questions.length, 0),
        },
      },
      'Document processed successfully',
    );
  }

  @Post('extract-keywords')
  @ApiOperation({ summary: 'Extract keywords from a text chunk' })
  async extractKeywords(@Body('text') text: string) {
    if (!text) throw new BadRequestException('Text is required');
    const keywords = await this.keywordExtractor.extract(text);
    return ResponseUtil.success({ keywords }, 'Keywords extracted successfully');
  }

  @Post('generate-questions')
  @ApiOperation({ summary: 'Generate hypothetical questions (HyDE) from text' })
  async generateQuestions(@Body('text') text: string) {
    if (!text) throw new BadRequestException('Text is required');
    const questions = await this.questionGenerator.generate(text);
    return ResponseUtil.success({ questions }, 'Questions generated successfully');
  }
}
