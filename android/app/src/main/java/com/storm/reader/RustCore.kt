package com.storm.reader

object RustCore {
    init {
        System.loadLibrary("storm_reader_core")
    }

    external fun startServer(dataDir: String, privateDir: String, osLang: String): String
    external fun onStorageReady(newDataDir: String)
    external fun importFile(filePath: String, openFirst: Boolean)
    external fun importFolder(folderPath: String, recursive: Boolean, addWatch: Boolean)
    external fun setBookCover(bookId: String, imagePath: String)
    external fun pushStateNow()
}
