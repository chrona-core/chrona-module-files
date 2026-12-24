export const moduleConfig = {
  "manifestVersion": 1,
  "version": "0.2.0",
  "provides": {
    "documents": "1.0.0"
  },
  "requires": {
    "kernel.lifecycle": "^1.1.0",
    "web.pages": "^1.1.0"
  },
  "name": "files",
  "description": "Browse, read, write and organize documents; inspect and restore file history.",
  "entry": "index.ts",
  "content": true,
  "register": true,
  "registrationKeys": {
    "web.page-set": [
      "main",
      "sidebar",
      "preview",
      "workspace"
    ]
  },
  "uses": [
    "web.page-set"
  ],
  "effects": [],
  "data": {
    "schema": 1
  },
  "tests": [
    "test.ts"
  ],
  "tools": [
    {
      "name": "file-transfer",
      "contract": "documents",
      "description": "Grant Web one authenticated upload or download for an application file reference.",
      "visibility": [
        "modules"
      ],
      "agentCallable": false,
      "agentTool": false,
      "idempotent": true,
      "readOnly": true,
      "parameters": {
        "type": "object",
        "properties": {
          "action": {
            "type": "string",
            "enum": [
              "read",
              "write"
            ]
          },
          "ref": {
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "mime": {
            "type": "string"
          }
        },
        "required": [
          "action",
          "ref"
        ]
      },
      "output": {
        "type": "object",
        "properties": {
          "port": {
            "type": "integer"
          },
          "token": {
            "type": "string"
          }
        },
        "required": [
          "port",
          "token"
        ],
        "additionalProperties": false
      }
    },
    {
      "name": "list",
      "description": "List a document directory.",
      "examples": [
        {
          "args": {
            "dir": "reports"
          },
          "result": {
            "dir": "reports",
            "parent": "",
            "entries": [],
            "truncated": false
          }
        }
      ],
      "sideEffects": [],
      "errors": [
        {
          "code": "error",
          "description": "The directory is missing or unsafe.",
          "recovery": "Check the directory path and use a path inside the documents area."
        }
      ],
      "output": {
        "anyOf": [
          {
            "type": "object",
            "properties": {
              "dir": {
                "type": "string",
                "description": "Directory path relative to the content root. The root is returned as an empty string."
              },
              "parent": {
                "type": [
                  "string",
                  "null"
                ]
              },
              "entries": {
                "type": "array",
                "items": {
                  "type": "object",
                  "properties": {
                    "name": {
                      "type": "string"
                    },
                    "kind": {
                      "enum": [
                        "directory",
                        "file"
                      ]
                    },
                    "path": {
                      "type": "string",
                      "description": "Safe file or directory path relative to the content root."
                    }
                  },
                  "required": [
                    "name",
                    "kind",
                    "path"
                  ],
                  "additionalProperties": false
                }
              },
              "truncated": {
                "type": "boolean"
              }
            },
            "required": [
              "dir",
              "parent",
              "entries",
              "truncated"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "error": {
                "type": "string"
              }
            },
            "required": [
              "error"
            ],
            "additionalProperties": false
          }
        ]
      },
      "parameters": {
        "type": "object",
        "properties": {
          "dir": {
            "type": "string",
            "description": "Directory relative to the content root. Omit or use an empty string for the root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."
          }
        }
      }
    },
    {
      "name": "read",
      "contract": "documents",
      "description": "Read text (truncated to fit); binary files return size and MIME only.",
      "examples": [
        {
          "args": {
            "path": "reports/summary.txt"
          }
        }
      ],
      "sideEffects": [],
      "errors": [
        {
          "code": "error",
          "description": "The file is missing or unsafe.",
          "recovery": "Check the file path with files.list."
        }
      ],
      "output": {
        "anyOf": [
          {
            "type": "object",
            "properties": {
              "size": {
                "type": "integer"
              },
              "mime": {
                "type": "string"
              },
              "content": {
                "type": "string"
              },
              "truncated": {
                "type": "boolean"
              }
            },
            "required": [
              "size",
              "mime"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "error": {
                "type": "string"
              }
            },
            "required": [
              "error"
            ],
            "additionalProperties": false
          }
        ]
      },
      "parameters": {
        "type": "object",
        "properties": {
          "path": {
            "type": "string",
            "description": "File path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."
          }
        },
        "required": [
          "path"
        ]
      },
      "visibility": [
        "modules",
        "owner"
      ]
    },
    {
      "name": "write",
      "description": "Write a text document, keeping its history.",
      "examples": [
        {
          "args": {
            "path": "reports/summary.txt",
            "content": "Updated summary"
          },
          "result": {
            "ok": true
          }
        }
      ],
      "sideEffects": [
        "Writes or replaces a document and records its prior and current version in history."
      ],
      "errors": [
        {
          "code": "error",
          "description": "The path is invalid or cannot be written safely.",
          "recovery": "Use a relative path inside the documents area and correct the content."
        }
      ],
      "output": {
        "anyOf": [
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              }
            },
            "required": [
              "ok"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "error": {
                "type": "string"
              }
            },
            "required": [
              "error"
            ],
            "additionalProperties": false
          }
        ]
      },
      "parameters": {
        "type": "object",
        "properties": {
          "path": {
            "type": "string",
            "description": "File path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."
          },
          "content": {
            "type": "string"
          },
          "expectedContent": {
            "type": "string",
            "description": "Only save if the complete original text still matches."
          }
        },
        "required": [
          "path",
          "content"
        ]
      }
    },
    {
      "name": "copy",
      "agentTool": false,
      "visibility": [
        "owner"
      ],
      "description": "Copy a document to a new library path without overwriting.",
      "examples": [
        {
          "args": {
            "from": "notes.txt",
            "to": "copy.txt"
          },
          "result": {
            "ok": true
          }
        }
      ],
      "sideEffects": [
        "Copy a document to a new library path without overwriting."
      ],
      "errors": [
        {
          "code": "error",
          "description": "The source is missing, a path is unsafe, or the destination already exists.",
          "recovery": "List both directories, then choose an existing source and unused destination."
        }
      ],
      "output": {
        "anyOf": [
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              }
            },
            "required": [
              "ok"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "error": {
                "type": "string"
              }
            },
            "required": [
              "error"
            ],
            "additionalProperties": false
          }
        ]
      },
      "parameters": {
        "type": "object",
        "properties": {
          "from": {
            "type": "string",
            "description": "Source file or directory path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."
          },
          "to": {
            "type": "string",
            "description": "Destination path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."
          }
        },
        "required": [
          "from",
          "to"
        ]
      }
    },
    {
      "name": "mkdir",
      "agentTool": false,
      "visibility": [
        "owner"
      ],
      "description": "Create a new document folder without overwriting.",
      "examples": [
        {
          "args": {
            "path": "reports"
          },
          "result": {
            "ok": true
          }
        }
      ],
      "sideEffects": [
        "Create a new document folder without overwriting."
      ],
      "errors": [
        {
          "code": "error",
          "description": "The source is missing, a path is unsafe, or the destination already exists.",
          "recovery": "List both directories, then choose an existing source and unused destination."
        }
      ],
      "output": {
        "anyOf": [
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              }
            },
            "required": [
              "ok"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "error": {
                "type": "string"
              }
            },
            "required": [
              "error"
            ],
            "additionalProperties": false
          }
        ]
      },
      "parameters": {
        "type": "object",
        "properties": {
          "path": {
            "type": "string",
            "description": "New relative folder path under the document library."
          }
        },
        "required": [
          "path"
        ]
      }
    },
    {
      "name": "move",
      "description": "Move a file or directory without overwriting an existing item.",
      "examples": [
        {
          "args": {
            "from": "drafts/summary.txt",
            "to": "reports/summary.txt"
          },
          "result": {
            "ok": true
          }
        }
      ],
      "sideEffects": [
        "Moves the file or directory and records affected file versions in history."
      ],
      "errors": [
        {
          "code": "error",
          "description": "The source is missing, a path is unsafe, or the destination already exists.",
          "recovery": "List both directories, then choose an existing source and unused destination."
        }
      ],
      "output": {
        "anyOf": [
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              }
            },
            "required": [
              "ok"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "error": {
                "type": "string"
              }
            },
            "required": [
              "error"
            ],
            "additionalProperties": false
          }
        ]
      },
      "parameters": {
        "type": "object",
        "properties": {
          "from": {
            "type": "string",
            "description": "Source file or directory path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."
          },
          "to": {
            "type": "string",
            "description": "Destination path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."
          }
        },
        "required": [
          "from",
          "to"
        ]
      }
    },
    {
      "name": "delete",
      "description": "Move a file or directory into .trash, preserving its history.",
      "examples": [
        {
          "args": {
            "path": "drafts/old.txt"
          },
          "result": {
            "ok": true,
            "path": ".trash/<generated-id>/drafts/old.txt"
          }
        }
      ],
      "sideEffects": [
        "Moves the file or directory under .trash; it does not permanently erase it."
      ],
      "errors": [
        {
          "code": "error",
          "description": "The path is missing or unsafe.",
          "recovery": "Check the path with files.list; the item is not removed when this call fails."
        }
      ],
      "output": {
        "anyOf": [
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              },
              "path": {
                "type": "string",
                "description": "Safe path to the moved file or directory under .trash, relative to the content root."
              }
            },
            "required": [
              "ok",
              "path"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "error": {
                "type": "string"
              }
            },
            "required": [
              "error"
            ],
            "additionalProperties": false
          }
        ]
      },
      "parameters": {
        "type": "object",
        "properties": {
          "path": {
            "type": "string",
            "description": "File or directory path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."
          }
        },
        "required": [
          "path"
        ]
      }
    },
    {
      "name": "history",
      "description": "List the last 20 file versions, oldest first; deleted versions are marked.",
      "examples": [
        {
          "args": {
            "path": "reports/summary.txt"
          },
          "result": {
            "versions": []
          }
        }
      ],
      "sideEffects": [],
      "output": {
        "anyOf": [
          {
            "type": "object",
            "properties": {
              "versions": {
                "type": "array",
                "items": {
                  "type": "object",
                  "properties": {
                    "version": {
                      "type": "string"
                    },
                    "at": {
                      "type": "string"
                    },
                    "size": {
                      "type": "integer"
                    },
                    "deleted": {
                      "type": "boolean"
                    },
                    "hash": {
                      "type": [
                        "string",
                        "null"
                      ]
                    }
                  },
                  "required": [
                    "version",
                    "at",
                    "size",
                    "deleted",
                    "hash"
                  ],
                  "additionalProperties": false
                }
              }
            },
            "required": [
              "versions"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "error": {
                "type": "string"
              }
            },
            "required": [
              "error"
            ],
            "additionalProperties": false
          }
        ]
      },
      "parameters": {
        "type": "object",
        "properties": {
          "path": {
            "type": "string",
            "description": "File path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."
          }
        },
        "required": [
          "path"
        ]
      }
    },
    {
      "name": "restore",
      "description": "Restore a file from a version returned by history.",
      "examples": [
        {
          "args": {
            "path": "reports/summary.txt",
            "version": "<version-id-from-history>"
          },
          "result": {
            "ok": true
          }
        }
      ],
      "sideEffects": [
        "Replaces the current file content with a selected historical version and records history."
      ],
      "errors": [
        {
          "code": "error",
          "description": "The requested version is missing or was a deletion record.",
          "recovery": "Call files.history and select a listed non-deleted version."
        }
      ],
      "output": {
        "anyOf": [
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              }
            },
            "required": [
              "ok"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "error": {
                "type": "string"
              }
            },
            "required": [
              "error"
            ],
            "additionalProperties": false
          }
        ]
      },
      "parameters": {
        "type": "object",
        "properties": {
          "path": {
            "type": "string",
            "description": "File path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."
          },
          "version": {
            "type": "string",
            "description": "Exact version identifier for an existing revision returned by files.history for this path. Choose a revision with deleted set to false."
          }
        },
        "required": [
          "path",
          "version"
        ]
      }
    }
  ],
  "admin": false,
  "metadata": {
    "schema": 1,
    "title": "Files",
    "titleZh": "文件",
    "description": "在浏览器中浏览、编辑和整理文档，并查看文件历史。",
    "descriptionEn": "Browse, edit, and organize documents and view file history.",
    "category": "Productivity",
    "categoryZh": "效率工具",
    "icon": "folder-open"
  }
};
