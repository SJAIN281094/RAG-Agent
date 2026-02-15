import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  UploadedFile,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { DocumentsService } from './documents.service';
import { InsertDocumentsDto, SearchDocumentsDto, AskQuestionDto } from './dto';

@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  /**
   * POST /documents
   * Insert one or more documents into the vector store.
   */
  @Post()
  async insertDocuments(@Body() dto: InsertDocumentsDto) {
    return this.documentsService.insertDocuments(dto);
  }

  /**
   * POST /documents/upload-pdf
   * Upload a PDF file, extract text, chunk it, and store in the vector database.
   */
  @Post('upload-pdf')
  @UseInterceptors(FileInterceptor('file'))
  async uploadPdf(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 20 * 1024 * 1024 }), // 20 MB
          new FileTypeValidator({ fileType: 'application/pdf' }),
        ],
      }),
    )
    file: Express.Multer.File,
    @Body('chunkSize') chunkSize?: string,
    @Body('chunkOverlap') chunkOverlap?: string,
  ) {
    return this.documentsService.uploadPdf(file, {
      chunkSize: chunkSize ? parseInt(chunkSize, 10) : undefined,
      chunkOverlap: chunkOverlap ? parseInt(chunkOverlap, 10) : undefined,
    });
  }

  /**
   * POST /documents/search
   * Perform semantic similarity search.
   */
  @Post('search')
  @HttpCode(HttpStatus.OK)
  async searchDocuments(@Body() dto: SearchDocumentsDto) {
    return this.documentsService.searchDocuments(dto);
  }

  /**
   * POST /documents/ask
   * RAG-powered question answering using stored documents as context.
   */
  @Post('ask')
  @HttpCode(HttpStatus.OK)
  async askQuestion(@Body() dto: AskQuestionDto) {
    return this.documentsService.askQuestion(dto);
  }

  /**
   * GET /documents/stats
   * Get collection statistics.
   */
  @Get('stats')
  async getStats() {
    return this.documentsService.getStats();
  }

  /**
   * GET /documents
   * List documents with optional pagination and filter.
   */
  @Get()
  async listDocuments(
    @Query('filter') filter?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.documentsService.listDocuments({
      filter,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    });
  }

  /**
   * GET /documents/:id
   * Get a single document by ID.
   */
  @Get(':id')
  async getDocument(@Param('id') id: string) {
    return this.documentsService.getDocumentById(id);
  }

  /**
   * DELETE /documents/:id
   * Delete a single document by ID.
   */
  @Delete(':id')
  async deleteDocument(@Param('id') id: string) {
    return this.documentsService.deleteDocuments([id]);
  }

  /**
   * POST /documents/delete-batch
   * Delete multiple documents by IDs.
   */
  @Post('delete-batch')
  @HttpCode(HttpStatus.OK)
  async deleteBatch(@Body('ids') ids: string[]) {
    return this.documentsService.deleteDocuments(ids);
  }

  /**
   * POST /documents/delete-by-filter
   * Delete documents matching a filter expression.
   */
  @Post('delete-by-filter')
  @HttpCode(HttpStatus.OK)
  async deleteByFilter(@Body('filter') filter: string) {
    return this.documentsService.deleteByFilter(filter);
  }

  /**
   * POST /documents/reset
   * Drop and recreate the collection. WARNING: All data will be lost.
   */
  @Post('reset')
  @HttpCode(HttpStatus.OK)
  async resetCollection() {
    return this.documentsService.resetCollection();
  }
}
